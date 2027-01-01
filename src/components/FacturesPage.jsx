import { memeLivreur } from '../lib/espaceLivreur';
import React, { useState, useMemo, useEffect } from 'react';
import { findCityRow, feeFromRow } from '../lib/cityMatch';
import { Plus, Printer, X, Eye, ArrowLeft, Trash2, RefreshCw, Folder, FolderOpen, ChevronDown, ChevronRight, FileUp } from 'lucide-react';
import { loadFactures, saveFactures, loadFacturesRemote, supprimerFacture, fusionnerFactures, lireSupprimees, nextRef, ELIGIBLE_STATUSES, estFacturable, statusLabel, dedupeFactures, facturesParCommande, aRefacturer, ignorerRefacture, chargerIgnoresRefacture } from '../data/factures';
import { supabase } from '../lib/supabase';
import { cloudGet, cloudSet } from '../lib/cloudSettings';
import { fmtDate } from '../lib/dateUtils';
import { useToast } from './Toast';
import ImportOzonModal from './factures/ImportOzonModal';

/* ─── Auto-fetch Ozone cities frais ─── */
async function fetchOzoneFrais(livreurId) {
  try {
    const res = await fetch('https://api.ozonexpress.ma/cities');
    const raw = await res.json();
    let arr;
    if (raw.CITIES && typeof raw.CITIES === 'object' && !Array.isArray(raw.CITIES)) arr = Object.values(raw.CITIES);
    else if (Array.isArray(raw)) arr = raw;
    else if (Array.isArray(raw.cities)) arr = raw.cities;
    else if (Array.isArray(raw.data)) arr = raw.data;
    else { const nested = Object.values(raw).find(v => typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 3); arr = nested ? Object.values(nested) : []; }
    if (!arr?.length) return [];
    const mapped = arr.map((c, i) => ({
      id: String(c.ID || c.id || c.city_id || i + 1),
      ville: c.NAME || c.name || c.city_name || c.CITY_NAME || '?',
      livre: parseFloat(c['DELIVERED-PRICE'] || c.delivered_price || c.tarif_livre || c.price || 35) || 35,
      annule: parseFloat(c['RETURNED-PRICE'] || c.returned_price || c.tarif_annule || 0) || 0,
      refuse: parseFloat(c['REFUSED-PRICE'] || c.refused_price || c.tarif_refuse || 0) || 0,
      change: parseFloat(c['CHANGED-PRICE'] || c.changed_price || c['DELIVERED-PRICE'] || c.price || 35) || 35,
    })).filter(c => c.ville !== '?');
    if (mapped.length) {
      const key = `frais_${livreurId}`;
      localStorage.setItem(key, JSON.stringify(mapped));
      cloudSet(key, mapped);
    }
    return mapped;
  } catch { return []; }
}

/* ─── helpers ─── */
function fmt(n) { return Number(n || 0).toFixed(2); }
/* Heure dans le fuseau de l'application (Réglages, Casablanca par défaut),
   pas celui du téléphone : un appareil réglé sur un autre fuseau créait des
   factures décalées d'une heure. Format inchangé « jj/mm/aaaa hh:mm ». */
function nowTs() {
  return fmtDate(new Date()).slice(0, 16);
}

const STATUT_STYLE = {
  en_attente: 'bg-blue-500 text-white',
  paye:       'bg-green-500 text-white',
  cloture:    'bg-gray-400 text-white',
};
const STATUT_LABEL = { en_attente: 'Ouvert', paye: 'Versé', cloture: 'Clôturé' };

/* Horodatage d'une facture (« jj/mm/aaaa hh:mm »), pour le tri. */
function tsFacture(f) {
  const m = /(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(f?.dateCreation || '');
  if (!m) return 0;
  return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime();
}

/* ─── Facture Detail View ─── */
function FactureDetail({ facture, onBack, onUpdate, onDelete, orders = [] }) {
  const toast = useToast();
  const [recalculating, setRecalculating] = useState(false);

  async function recalculerFrais() {
    setRecalculating(true);
    try {
      let livreursList = JSON.parse(localStorage.getItem('livreurs') || '[]');
      if (!livreursList.length) {
        const remote = await cloudGet('livreurs');
        if (Array.isArray(remote) && remote.length) {
          livreursList = remote;
          localStorage.setItem('livreurs', JSON.stringify(remote));
        }
      }
      const fraisCache = {};
      await Promise.all(livreursList.map(async (l) => {
        const remote = await cloudGet(`frais_${l.id}`);
        if (Array.isArray(remote) && remote.length) {
          localStorage.setItem(`frais_${l.id}`, JSON.stringify(remote));
          fraisCache[l.id] = remote;
        } else {
          const local = JSON.parse(localStorage.getItem(`frais_${l.id}`) || '[]');
          if (local.length) { fraisCache[l.id] = local; return; }
          if (l.isOzone) {
            const oz = await fetchOzoneFrais(l.id);
            if (oz.length) { fraisCache[l.id] = oz; return; }
          }
          fraisCache[l.id] = [];
        }
      }));
      /* Le colis est une COPIE de la commande au moment de la facture. Corriger
         une ville, un statut ou cocher « échange » ensuite ne changeait donc
         rien : le recalcul relisait la copie périmée. La commande fait foi
         quand elle existe encore, et la copie est remise à jour avec elle. */
      const updatedColis = facture.colis.map(c => {
        // Refacturée ailleurs : figée (statut d'origine, 0 DH) — sinon le
        // recalcul la repasserait « Livré » et compterait son argent deux fois.
        if (c.refactureDans) return c;
        const order = orders?.find(o => o.id === c.orderId);
        const city = order?.recipient?.city || c.city;
        const status = order?.status || c.status;
        const isEchange = order ? !!order.echange : !!c.echange;
        const auto = getLivreurFrais(facture.livreur, city, status, fraisCache, livreursList, isEchange);
        return {
          ...c, city, status, echange: isEchange,
          prix: order ? (order.price ?? c.prix) : c.prix,
          recipient: order?.recipient?.name || c.recipient,
          phone: order?.recipient?.phone || c.phone,
          fraisLivraison: auto !== null ? auto : c.fraisLivraison,
        };
      });
      const totalLivre = updatedColis.filter(c => c.status === 'livre').reduce((s, c) => s + (c.prix || 0), 0);
      const totalFrais = updatedColis.reduce((s, c) => s + (c.fraisLivraison || 0), 0);
      onUpdate({ ...facture, colis: updatedColis, totalLivre, totalFrais, totalNet: totalLivre - totalFrais });
      /* Compte rendu : sans lui, un recalcul sans effet — ville toujours absente
         du tarif — ne se distingue pas d'un recalcul réussi. */
      const changed = updatedColis.filter((c, i) => c.fraisLivraison !== facture.colis[i]?.fraisLivraison).length;
      const unknown = updatedColis.filter(c => !c.fraisLivraison).map(c => c.city).filter(Boolean);
      toast.success(changed ? `${changed} frais mis à jour` : 'Aucun frais modifié');
      if (unknown.length) toast.error(`Sans tarif : ${[...new Set(unknown)].join(', ')}`);
    } catch (e) { console.error('Recalcul failed:', e); }
    setRecalculating(false);
  }

  /* Un zéro n'est anormal que sur un colis réellement porté au client : une
     commande annulée peut légitimement ne rien coûter. */
  const fraisAbsent = (c) => !(c.fraisLivraison > 0) && (c.status === 'livre' || c.status === 'change');

  /* Correction à la main, pour les villes qu'aucun tarif ne couvre. Les totaux
     de la facture suivent immédiatement : les laisser en arrière rendrait le
     montant versé au livreur faux. */
  function setFraisColis(index, value) {
    const v = parseFloat(value);
    const frais = Number.isFinite(v) && v >= 0 ? v : 0;
    const colis = facture.colis.map((c, i) => (i === index ? { ...c, fraisLivraison: frais } : c));
    const totalLivre = colis.filter(c => c.status === 'livre').reduce((s, c) => s + (c.prix || 0), 0);
    const totalFrais = colis.reduce((s, c) => s + (c.fraisLivraison || 0), 0);
    onUpdate({ ...facture, colis, totalLivre, totalFrais, totalNet: totalLivre - totalFrais });
  }

  function toggleCloture() {
    const updated = { ...facture, locked: !facture.locked, statut: !facture.locked ? 'cloture' : 'en_attente' };
    onUpdate(updated);
  }
  function toggleVerse() {
    if (facture.statut === 'paye') {
      onUpdate({ ...facture, statut: 'en_attente', locked: false, datePaiement: null });
    } else {
      onUpdate({ ...facture, statut: 'paye', locked: true, datePaiement: nowTs() });
    }
  }

  const nb = (st) => facture.colis.filter(c => c.status === st).length;
  const nbLivres = nb('livre'), nbRefuses = nb('refuse'), nbAutres = facture.colis.length - nbLivres - nbRefuses;
  const statutCls = {
    paye: 'bg-emerald-100 text-emerald-700 ring-emerald-200',
    cloture: 'bg-gray-100 text-gray-600 ring-gray-200',
    en_attente: 'bg-blue-100 text-blue-700 ring-blue-200',
  }[facture.statut] || 'bg-gray-100 text-gray-600 ring-gray-200';
  const badgeColis = (st) => st === 'livre' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
    : st === 'refuse' ? 'bg-red-50 text-red-600 ring-red-200'
    : st === 'change' ? 'bg-violet-50 text-violet-700 ring-violet-200'
    : 'bg-gray-50 text-gray-600 ring-gray-200';
  const champFrais = (c, i, large) => facture.locked ? (
    c.fraisLivraison > 0
      ? <span className="text-red-500 font-medium whitespace-nowrap">−{fmt(c.fraisLivraison)} DH</span>
      : <span className="text-gray-300 font-medium whitespace-nowrap">0.00 DH</span>
  ) : (
    <input type="number" min="0" step="0.01" inputMode="decimal"
      defaultValue={c.fraisLivraison ?? ''}
      onBlur={(e) => setFraisColis(i, e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      placeholder="0.00"
      title={fraisAbsent(c) ? 'Aucun tarif pour cette ville — saisis le montant réel' : 'Frais de livraison'}
      className={`${large ? 'w-24' : 'w-20'} border rounded-lg px-2 py-1 text-right text-sm text-red-600 focus:outline-none focus:ring-2 focus:ring-blue-300 ${fraisAbsent(c) ? 'border-amber-400 bg-amber-50' : 'border-gray-200'}`} />
  );

  return (
    <div className="min-h-full bg-gray-50">
      {/* Barre du haut : retour, numéro, actions */}
      <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-gray-200">
        <div className="max-w-5xl mx-auto pl-16 pr-4 sm:px-6 py-3 flex items-center gap-3">
          <button onClick={onBack} aria-label="Retour à la liste"
            className="shrink-0 w-9 h-9 grid place-items-center rounded-full border border-gray-200 text-gray-600 hover:bg-gray-100">
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">Facture livreur</p>
            <h1 className="font-mono font-bold text-gray-900 text-sm sm:text-base truncate">{facture.ref}</h1>
          </div>
          <button onClick={() => printFacture(facture, toast)}
            className="shrink-0 flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-gray-900 text-white rounded-lg text-sm font-semibold hover:bg-black">
            <Printer size={15} /> <span className="hidden sm:inline">Télécharger</span> PDF
          </button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Résumé : montant net en grand */}
        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 text-white p-5 sm:p-6 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-white/60 font-semibold">Total net à recevoir</p>
              <p className="mt-1 text-3xl sm:text-4xl font-bold tabular-nums whitespace-nowrap">{fmt(facture.totalNet)} <span className="text-lg text-white/70">DH</span></p>
            </div>
            <span className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold ring-1 ${statutCls}`}>{STATUT_LABEL[facture.statut]}</span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <p className="text-[11px] text-white/60">Encaissé (CRBT)</p>
              <p className="font-semibold tabular-nums whitespace-nowrap">{fmt(facture.totalLivre)} DH</p>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <p className="text-[11px] text-white/60">Frais livreur</p>
              <p className="font-semibold tabular-nums text-red-300 whitespace-nowrap">−{fmt(facture.totalFrais)} DH</p>
            </div>
          </div>
        </div>

        {/* Informations */}
        <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-sm">
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 text-sm">
            <div><dt className="text-xs text-gray-400">Livreur</dt><dd className="font-semibold text-gray-900 truncate">{facture.livreur || '—'}</dd></div>
            <div><dt className="text-xs text-gray-400">Date</dt><dd className="font-semibold text-gray-900">{facture.dateCreation || '—'}</dd></div>
            <div><dt className="text-xs text-gray-400">Colis</dt><dd className="font-semibold text-gray-900">{facture.colis.length}</dd></div>
            <div><dt className="text-xs text-gray-400">Téléphone</dt><dd className="font-semibold text-gray-900">{facture.phone || '—'}</dd></div>
            {facture.datePaiement && (
              <div className="col-span-2 sm:col-span-4"><dt className="text-xs text-gray-400">Versé le</dt><dd className="font-semibold text-emerald-700">{facture.datePaiement}</dd></div>
            )}
          </dl>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 font-semibold">{nbLivres} livré{nbLivres > 1 ? 's' : ''}</span>
            {nbRefuses > 0 && <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-600 ring-1 ring-red-200 font-semibold">{nbRefuses} refusé{nbRefuses > 1 ? 's' : ''}</span>}
            {nbAutres > 0 && <span className="px-2.5 py-1 rounded-full bg-gray-50 text-gray-600 ring-1 ring-gray-200 font-semibold">{nbAutres} autre{nbAutres > 1 ? 's' : ''}</span>}
          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-3 gap-2">
          <button onClick={recalculerFrais} disabled={recalculating}
            className="flex items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl bg-white border border-gray-200 text-gray-700 text-xs sm:text-sm font-semibold hover:bg-gray-50 disabled:opacity-50">
            <RefreshCw size={14} className={recalculating ? 'animate-spin' : ''} /> Recalculer
          </button>
          <button onClick={toggleCloture}
            className={`px-2 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition ${facture.locked ? 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50' : 'bg-amber-500 text-white hover:bg-amber-600'}`}>
            {facture.locked ? 'Rouvrir' : 'Clôturer'}
          </button>
          <button onClick={() => onDelete(facture.id)}
            className="flex items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl bg-white border border-red-200 text-red-600 text-xs sm:text-sm font-semibold hover:bg-red-50">
            <Trash2 size={14} /> Supprimer
          </button>
        </div>

        {/* Colis — cartes sur téléphone */}
        <div className="sm:hidden space-y-2">
          <h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-gray-400">Colis ({facture.colis.length})</h3>
          {facture.colis.map((c, i) => (
            <div key={i} className={`bg-white border rounded-xl p-3.5 shadow-sm ${fraisAbsent(c) ? 'border-amber-300' : 'border-gray-200'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold text-blue-600">{c.orderId}</p>
                  <p className="text-sm font-semibold text-gray-900 truncate">{c.recipient || '—'}</p>
                  <p className="text-xs text-gray-500 truncate">{[c.city, c.phone].filter(Boolean).join(' · ') || '—'}</p>
                </div>
                <span className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full font-semibold ring-1 ${badgeColis(c.status)}`}>{statusLabel(c.status)}</span>
                {c.refactureDans && <span className="shrink-0 text-[10px] font-semibold text-amber-700">↻ refacturée dans {c.refactureDans}</span>}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5">
                <div>
                  <p className="text-[11px] text-gray-400">Montant</p>
                  <p className="text-sm font-bold text-gray-900 tabular-nums">{fmt(c.prix)} DH</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-gray-400">Frais</p>
                  {champFrais(c, i, true)}
                </div>
              </div>
              {c.date && <p className="mt-2 text-[11px] text-gray-400">{c.date}</p>}
            </div>
          ))}
        </div>

        {/* Colis — tableau à l'écran large */}
        <div className="hidden sm:block bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
            <h3 className="font-bold text-gray-800 text-sm">Colis de la facture</h3>
            <span className="text-xs text-gray-400">{facture.colis.length} colis</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  {['Commande', 'Client', 'Ville', 'Statut', 'Montant', 'Frais', 'Date'].map(h => (
                    <th key={h} className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap ${['Montant', 'Frais'].includes(h) ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {facture.colis.map((c, i) => (
                  <tr key={i} className={`${i % 2 ? 'bg-gray-50/60' : 'bg-white'} ${fraisAbsent(c) ? '!bg-amber-50' : ''}`}>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-blue-600 whitespace-nowrap">{c.orderId}</td>
                    <td className="px-4 py-3">
                      <p className="text-gray-900 font-medium">{c.recipient || '—'}</p>
                      {c.phone && <p className="text-xs text-gray-400">{c.phone}</p>}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{c.city || '—'}</td>
                    <td className="px-4 py-3"><span className={`text-xs px-2 py-0.5 rounded-full font-semibold ring-1 whitespace-nowrap ${badgeColis(c.status)}`}>{statusLabel(c.status)}</span>
                      {c.refactureDans && <div className="text-[10px] font-semibold text-amber-700 mt-1">↻ refacturée dans {c.refactureDans}</div>}</td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900 tabular-nums whitespace-nowrap">{fmt(c.prix)} DH</td>
                    <td className="px-4 py-3 text-right">{champFrais(c, i, false)}</td>
                    <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">{c.date || '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Totaux</td>
                  <td className="px-4 py-3 text-right font-bold text-gray-900 tabular-nums whitespace-nowrap">{fmt(facture.totalLivre)} DH</td>
                  <td className="px-4 py-3 text-right font-bold text-red-500 tabular-nums whitespace-nowrap">−{fmt(facture.totalFrais)} DH</td>
                  <td className="px-4 py-3 font-bold text-emerald-700 tabular-nums whitespace-nowrap">= {fmt(facture.totalNet)} DH</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── PDF print ─── */
function esc(s) { return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
// Logo VICTOURY pour la facture : image configurée dans les Paramètres si présente,
// sinon un wordmark vectoriel (SVG) — un vrai « visuel », net à l'impression.
function factureLogoHtml() {
  try {
    const cfg = JSON.parse(localStorage.getItem('victoury_app_config') || '{}');
    if (cfg.appLogo) return `<img src="${cfg.appLogo}" alt="VICTOURY" style="height:70px;object-fit:contain;display:block" />`;
  } catch {}
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='52' viewBox='0 0 300 52'><text x='0' y='40' font-family='Georgia, "Times New Roman", serif' font-size='46' font-weight='700' letter-spacing='6' fill='#000'>VICTOURY</text></svg>`;
  return `<img src="data:image/svg+xml;utf8,${encodeURIComponent(svg)}" alt="VICTOURY" style="height:56px;display:block" />`;
}

function printFacture(f, toast) {
  const rows = f.colis.map((c, i) => {
    const net = (c.status === 'livre' ? (c.prix || 0) : 0) - (c.fraisLivraison || 0);
    return `
    <tr>
      <td class="c">${i + 1}</td>
      <td><b>${esc(c.orderId)}</b>${c.phone ? `<div class="ph">${esc(c.phone)}</div>` : ''}</td>
      <td>${esc(c.recipient || '—')}</td>
      <td>${esc(c.city || '—')}</td>
      <td class="c">${esc(statusLabel(c.status))}</td>
      <td class="r">${fmt(c.prix)} DH</td>
      <td class="r">${fmt(c.fraisLivraison)} DH</td>
      <td class="r"><b>${fmt(net)} DH</b></td>
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"/>
  <title>${f.ref}</title>
  <style>
    * { box-sizing: border-box; }
    @page { size: A4 portrait; margin: 14mm; }
    html, body { background:#fff; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color:#000; margin:0; }
    /* Conteneur au format A4 : centré à l'écran, plein cadre à l'impression. */
    .sheet { width: 190mm; max-width: 100%; margin: 12px auto; padding: 10mm; background:#fff; }
    @media print { .sheet { width:auto; margin:0; padding:0; box-shadow:none; } }
    @media screen { .sheet { box-shadow: 0 2px 14px rgba(0,0,0,.12); } }
    table { page-break-inside:auto; }
    tr { page-break-inside:avoid; page-break-after:auto; }
    thead { display:table-header-group; }
    .head { display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #000; padding-bottom:16px; }
    .brand .sub { font-size:11px; color:#000; margin-top:4px; }
    .company { text-align:left; font-size:11.5px; line-height:1.8; color:#000; }
    .company .cn { font-size:15px; font-weight:800; margin-bottom:3px; }
    .invbox { text-align:right; font-size:12px; line-height:1.7; color:#000; }
    .invbox .ref { font-size:15px; font-weight:800; color:#000; }
    .parties { display:flex; gap:16px; margin:18px 0; }
    .party { flex:1; border:1px solid #000; padding:10px 14px; font-size:11.5px; line-height:1.7; }
    .party .t { font-size:10px; text-transform:uppercase; letter-spacing:.5px; color:#000; font-weight:700; margin-bottom:3px; }
    table { width:100%; border-collapse:collapse; margin-top:6px; }
    th { background:#fff; color:#000; padding:8px 9px; text-align:left; font-size:10.5px; text-transform:uppercase; letter-spacing:.3px; border:1px solid #000; }
    td { padding:8px 9px; border:1px solid #000; font-size:11.5px; color:#000; }
    td.c { text-align:center; } td.r { text-align:right; }
    .ph { font-size:10px; color:#000; }
    .totbox { margin-top:18px; margin-left:auto; width:60%; border:1px solid #000; border-collapse:collapse; }
    .totbox .row { display:flex; justify-content:space-between; padding:8px 14px; font-size:12px; border-bottom:1px solid #000; color:#000; }
    .totbox .row.net { font-weight:800; font-size:14px; border-bottom:none; }
    .footer { margin-top:26px; text-align:center; color:#000; font-size:11px; }
    .footer .thanks { font-weight:700; color:#000; margin-top:6px; }
  </style></head><body>
  <div class="sheet">
  <div class="head">
    <div class="brand">
      ${factureLogoHtml()}
    </div>
    <div class="company">
      <div class="cn">VICTOURY</div>
      <div>Adresse : Casablanca</div>
      <div>Téléphone : 0660003913</div>
      <div>Email : victoury1@gmail.com</div>
      <div>Web site : victoury-maroc.com</div>
    </div>
  </div>

  <div class="parties">
    <div class="party">
      <div class="t">Facture</div>
      <div class="ref" style="font-size:15px;font-weight:800">${esc(f.ref)}</div>
      <div>Date : <b>${esc(f.dateCreation)}</b></div>
      <div>Colis : <b>${f.colis.length}</b> · Statut : <b>${esc(STATUT_LABEL[f.statut] || f.statut || '')}</b></div>
      ${f.datePaiement ? `<div>Payée le : <b>${esc(f.datePaiement)}</b></div>` : ''}
    </div>
    <div class="party">
      <div class="t">Livreur</div>
      <div><b>${esc(f.livreur || '—')}</b></div>
      <div style="margin-top:6px" class="t">Récapitulatif</div>
      <div>Livrés : <b>${f.colis.filter(c=>c.status==='livre').length}</b> · Refusés : <b>${f.colis.filter(c=>c.status==='refuse').length}</b> · Annulés : <b>${f.colis.filter(c=>c.status==='annule').length}</b></div>
    </div>
  </div>

  <table>
    <thead><tr>
      <th class="c">N°</th><th>Commande</th><th>Client</th><th>Ville</th>
      <th class="c">Statut</th><th class="r">Prix</th><th class="r">Frais</th><th class="r">Net</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>

  <div class="totbox">
    <div class="row"><span>Total Colis livrés</span><b>${fmt(f.totalLivre)} DH</b></div>
    <div class="row"><span>Total Frais</span><b>${fmt(f.totalFrais)} DH</b></div>
    <div class="row"><span>Frais supplémentaire</span><b>0.00 DH</b></div>
    <div class="row net"><span>TOTAL NET</span><span>${fmt(f.totalNet)} DH</span></div>
  </div>

  <div class="footer">
    Sauf erreur ou omission.
    <div class="thanks">VICTOURY vous remercie pour votre confiance 🤝</div>
  </div>
  </div>
  <script>window.onload=()=>window.print();</script>
  </body></html>`;

  const w = window.open('', '_blank');
  if (!w) { if (toast) toast.error('Popup bloqué — autorisez les popups pour télécharger le PDF.'); return; }
  w.document.write(html);
  w.document.close();
}

/* ─── helpers: get delivery fee from fraisList ─── */
/* Le rapprochement des noms de villes vit dans `cityMatch` : il est testé, et
   le rapport de profit en a besoin autant que les factures. */
function getLivreurFraisFromList(fraisList, city, status, isEchange) {
  return feeFromRow(findCityRow(fraisList, city), status, isEchange);
}

const normName = (s) => String(s || '').toLowerCase().trim();

function getLivreurFrais(livreurName, city, status, fraisCache, livreursList, isEchange) {
  try {
    const list = livreursList || JSON.parse(localStorage.getItem('livreurs') || '[]');
    const target = normName(livreurName);
    const liv = list.find(l => normName(l.nom) === target);
    if (!liv) return null;
    const fraisList = fraisCache?.[liv.id] || JSON.parse(localStorage.getItem(`frais_${liv.id}`) || '[]');
    return getLivreurFraisFromList(fraisList, city, status, isEchange);
  } catch { return null; }
}

/* ─── New Facture Modal ─── */
function NewFactureModal({ orders, onClose, onCreated }) {
  const [creating, setCreating] = useState(false);
  const [livreur, setLivreur] = useState('');
  const [fraisDefault, setFraisDefault] = useState(0);
  // Date de la facture (AAAA-MM-JJ) : '' = proposée automatiquement d'après
  // le mois d'entrée des commandes choisies (voir dateProposee).
  const [dateFact, setDateFact] = useState('');
  const [selected, setSelected] = useState({});
  const [fraisCache, setFraisCache] = useState({});
  const [livreursList, setLivreursList] = useState([]);

  /* Load frais from cloud for all livreurs so city matching works even without localStorage */
  useEffect(() => {
    (async () => {
    let list = JSON.parse(localStorage.getItem('livreurs') || '[]');
    if (!list.length) {
      const remote = await cloudGet('livreurs');
      if (Array.isArray(remote) && remote.length) {
        list = remote;
        localStorage.setItem('livreurs', JSON.stringify(remote));
      }
    }
    setLivreursList(list);
    Promise.all(
      list.map(async (l) => {
        const remote = await cloudGet(`frais_${l.id}`);
        if (Array.isArray(remote) && remote.length) {
          localStorage.setItem(`frais_${l.id}`, JSON.stringify(remote));
          return [l.id, remote];
        }
        const local = JSON.parse(localStorage.getItem(`frais_${l.id}`) || '[]');
        if (local.length) return [l.id, local];
        if (l.isOzone) {
          const ozoneFrais = await fetchOzoneFrais(l.id);
          if (ozoneFrais.length) return [l.id, ozoneFrais];
        }
        return [l.id, []];
      })
    ).then(entries => {
      const cache = Object.fromEntries(entries);
      setFraisCache(cache);
      /* Recalculate frais for already-selected orders once cache is ready */
      setSelected(prev => {
        if (!Object.keys(prev).length) return prev;
        const updated = { ...prev };
        for (const id of Object.keys(updated)) {
          const o = orders.find(x => x.id === id);
          if (!o) continue;
          const liv = o.recipient?.delivery || '';
          const auto = getLivreurFrais(liv, o.recipient?.city, o.status, cache, list);
          if (auto !== null) updated[id] = auto;
        }
        return updated;
      });
    });
    })();
  }, []);

  // Commandes déjà présentes dans une facture existante : à exclure de la
  // nouvelle facture — SAUF celles facturées « Annulé/Refusé » puis livrées :
  // leur argent n'a jamais été compté, elles reviennent ici (« à refacturer »).
  const parCommande = useMemo(() => {
    try { return facturesParCommande(loadFactures()); } catch { return new Map(); }
  }, []);

  const [ignoreTick, setIgnoreTick] = useState(0);
  useEffect(() => { chargerIgnoresRefacture().then(() => setIgnoreTick(t => t + 1)); }, []);
  const eligible = useMemo(() => orders.filter(o =>
    estFacturable(o)
    && (!parCommande.has(o.id) || aRefacturer(o, parCommande.get(o.id)))
    && (livreur ? normName(o.recipient?.delivery) === normName(livreur) : true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [orders, livreur, parCommande, ignoreTick]);

  const livreurs = useMemo(() => {
    const seen = new Map();
    orders.map(o => o.recipient?.delivery).filter(Boolean).forEach(n => {
      const k = normName(n);
      if (!seen.has(k)) seen.set(k, n);
    });
    return [...seen.values()];
  }, [orders]);

  function getFraisForOrder(o) {
    const auto = getLivreurFrais(o.recipient?.delivery || livreur, o.recipient?.city, o.status, fraisCache, livreursList, o.echange);
    // Refacturée : frais « livré » complet ici ; l'ancienne facture repasse à
    // 0 DH pour cette commande à la création (voir create).
    return auto !== null ? auto : fraisDefault;
  }

  function toggleAll() {
    if (Object.keys(selected).length === eligible.length) {
      setSelected({});
    } else {
      const s = {};
      eligible.forEach(o => { s[o.id] = getFraisForOrder(o); });
      setSelected(s);
    }
  }

  function toggleOne(id) {
    setSelected(prev => {
      const n = { ...prev };
      if (n[id] !== undefined) { delete n[id]; } else {
        const o = eligible.find(x => x.id === id);
        n[id] = o ? getFraisForOrder(o) : fraisDefault;
      }
      return n;
    });
  }

  const selOrders = eligible.filter(o => selected[o.id] !== undefined);
  /* Villes sans tarif chez le livreur : leurs frais retombent sur la valeur par
     défaut — 0 tant qu'elle n'est pas saisie. La facture partait alors avec une
     livraison gratuite, et le profit s'en trouvait gonflé sans que rien ne le
     dise. On les nomme AVANT la création. */
  const villesSansTarif = [...new Set(
    selOrders
      .filter(o => getLivreurFrais(o.recipient?.delivery || livreur, o.recipient?.city, o.status, fraisCache, livreursList, o.echange) === null)
      .map(o => o.recipient?.city || '—')
  )];
  const totalLivre = selOrders.filter(o => o.status === 'livre').reduce((s, o) => s + (o.price || 0), 0);
  const totalFrais = selOrders.reduce((s, o) => s + (selected[o.id] || 0), 0);
  const totalNet = totalLivre - totalFrais;

  /* Une facture faite le 2 décembre pour des colis entrés en novembre doit
     compter en NOVEMBRE (regroupement par mois, rapport de profit) : on
     propose le dernier jour du mois où la majorité des commandes sont
     entrées, s'il est antérieur au mois en cours. Modifiable. */
  const aujourdhui = fmtDate(new Date()).slice(0, 10); // jj/mm/aaaa
  const isoAujourdhui = `${aujourdhui.slice(6, 10)}-${aujourdhui.slice(3, 5)}-${aujourdhui.slice(0, 2)}`;
  const dateProposee = (() => {
    const compte = new Map();
    for (const o of selOrders) {
      const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(o.dateAdded || '');
      if (m) compte.set(`${m[3]}-${m[2]}`, (compte.get(`${m[3]}-${m[2]}`) || 0) + 1);
    }
    const mois = [...compte.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!mois || mois >= isoAujourdhui.slice(0, 7)) return isoAujourdhui;
    const [a, mm] = mois.split('-').map(Number);
    const dernier = new Date(a, mm, 0).getDate();
    return `${mois}-${String(dernier).padStart(2, '0')}`;
  })();
  const dateChoisie = dateFact || dateProposee;

  async function create() {
    if (!selOrders.length || creating) return;
    setCreating(true);
    const ref = await nextRef();
    const facture = {
      // id UNIQUE (distinct du ref) : deux factures ne doivent jamais partager d'id,
      // sinon un toggle/suppression en affecterait plusieurs.
      id: `${ref}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      ref,
      // Aujourd'hui : l'heure réelle. Autre jour (mois des commandes) : 23:59.
      dateCreation: dateChoisie === isoAujourdhui
        ? nowTs()
        : `${dateChoisie.slice(8, 10)}/${dateChoisie.slice(5, 7)}/${dateChoisie.slice(0, 4)} 23:59`,
      datePaiement: null,
      statut: 'en_attente',
      livreur: livreur || 'Manuel',
      colis: selOrders.map(o => ({
        orderId: o.id,
        status: o.status,
        // Retenu sur le colis : le recalcul des frais et le rapport de profit
        // n'ont pas toujours la commande d'origine sous la main.
        echange: !!o.echange,
        prix: o.price || 0,
        fraisLivraison: selected[o.id] || 0,
        recipient: o.recipient?.name,
        city: o.recipient?.city,
        phone: o.recipient?.phone,
        product: o.product?.name || '',
        date: o.dateUpdated || o.dateAdded || '',
      })),
      totalLivre,
      totalFrais,
      totalNet,
      locked: false,
      majLe: Date.now(),
    };
    /* Commandes refacturées (facturées « Annulé » puis livrées) : dans
       l'ancienne facture leur frais passe à 0 DH — le livreur n'est payé
       qu'une fois, au tarif « livré », dans cette nouvelle facture. */
    const refacturees = new Set(selOrders.filter(o => parCommande.has(o.id)).map(o => o.id));
    const anciennes = loadFactures().map(f => {
      if (!(f.colis || []).some(c => refacturees.has(c.orderId))) return f;
      const colis = f.colis.map(c => refacturees.has(c.orderId)
        ? { ...c, fraisLivraison: 0, refactureDans: ref }
        : c);
      const totalFraisF = colis.reduce((t, c) => t + (c.fraisLivraison || 0), 0);
      const totalLivreF = colis.filter(c => c.status === 'livre').reduce((t, c) => t + (c.prix || 0), 0);
      return { ...f, colis, totalFrais: totalFraisF, totalNet: totalLivreF - totalFraisF, majLe: Date.now() };
    });
    const list = [...anciennes, facture];
    saveFactures(list);
    onCreated(list);
    onClose();
  }

  const ic = 'border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 w-full';

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h2 className="font-bold text-gray-800 text-lg">Nouvelle facture</h2>
          <button onClick={onClose} aria-label="Fermer"><X size={16} className="text-gray-400" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Config */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Livreur</label>
              <select value={livreur} onChange={e => setLivreur(e.target.value)} className={ic}>
                <option value="">Tous les livreurs</option>
                {livreurs.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Frais livraison par défaut (DH)</label>
              <input type="number" value={fraisDefault} onChange={e => setFraisDefault(Number(e.target.value))} className={ic} />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Date de la facture (mois où elle compte)</label>
              <input type="date" value={dateChoisie} max={isoAujourdhui} onChange={e => setDateFact(e.target.value)} className={ic} />
              {dateChoisie !== isoAujourdhui && (
                <p className="mt-1 text-[11px] text-blue-700">
                  📅 Comptée dans le mois des commandes ({dateChoisie.slice(5, 7)}/{dateChoisie.slice(0, 4)}), pas aujourd'hui.
                  {!dateFact && ' Proposée automatiquement — modifiable.'}
                </p>
              )}
            </div>
          </div>

          {villesSansTarif.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
              ⚠️ <b>{villesSansTarif.length} ville{villesSansTarif.length > 1 ? 's' : ''} sans tarif</b> chez ce livreur :{' '}
              {villesSansTarif.slice(0, 10).join(', ')}
              {villesSansTarif.length > 10 && ` … (+${villesSansTarif.length - 10})`}.
              <div className="mt-1 text-amber-800">
                {fraisDefault > 0
                  ? <>Ces colis seront facturés au défaut ({fraisDefault} DH).</>
                  : <>Ces colis partiraient à <b>0 DH de livraison</b> et gonfleraient le profit. Saisis un montant par défaut, ou ajoute ces villes aux tarifs du livreur.</>}
              </div>
            </div>
          )}

          {/* Order list */}
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <div className="bg-gray-50 px-4 py-2 flex items-center gap-3 border-b border-gray-200">
              <input type="checkbox"
                checked={Object.keys(selected).length === eligible.length && eligible.length > 0}
                onChange={toggleAll} className="w-4 h-4" />
              <span className="text-xs font-semibold text-gray-500 uppercase">
                {eligible.length} commandes éligibles ({Object.keys(selected).length} sélectionnées)
              </span>
            </div>
            {eligible.length === 0 ? (
              <div className="py-8 text-center text-gray-400 text-sm">Aucune commande éligible</div>
            ) : (
              <div className="divide-y divide-gray-100 max-h-[45vh] overflow-y-auto">
                {eligible.map(o => {
                  const coche = selected[o.id] !== undefined;
                  const autoFrais = getLivreurFrais(o.recipient?.delivery || livreur, o.recipient?.city, o.status, fraisCache, livreursList, o.echange);
                  const badge = o.status === 'livre' ? 'bg-green-100 text-green-700 border-green-300'
                    : o.status === 'refuse' ? 'bg-red-100 text-red-700 border-red-300'
                    : o.status === 'annule' ? 'bg-orange-100 text-orange-700 border-orange-300'
                    : 'bg-gray-100 text-gray-600 border-gray-300';
                  return (
                    <div key={o.id} className={`px-3 sm:px-4 py-3 ${coche ? 'bg-blue-50/50' : 'bg-white'}`}>
                      {/* Ligne 1 : case, numéro, statut, prix */}
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input type="checkbox" checked={coche} onChange={() => toggleOne(o.id)} className="w-5 h-5 mt-0.5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-blue-700 font-mono truncate">{o.id}</span>
                            <span className="text-sm font-bold text-gray-900 whitespace-nowrap">{fmt(o.price)} DH</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="text-xs text-gray-600 truncate">
                              {o.recipient?.name}{o.recipient?.city ? ` · ${o.recipient.city}` : ''}
                            </span>
                            <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap ${badge}`}>{statusLabel(o.status)}</span>
                          </div>
                          {parCommande.has(o.id) && (
                            <div className="text-[11px] font-semibold text-amber-700 mt-1">
                              ↻ À refacturer : déjà dans {parCommande.get(o.id).map(e => `${e.ref} (${statusLabel(e.status)})`).join(', ')}
                              <button type="button" onClick={(e) => {
                                e.preventDefault(); e.stopPropagation();
                                if (!confirm(`Ne pas refacturer ${o.id} ? Elle disparaîtra de cette liste.`)) return;
                                ignorerRefacture(o.id);
                                setSelected(prev => { const n = { ...prev }; delete n[o.id]; return n; });
                                setIgnoreTick(t => t + 1);
                              }} className="ml-2 text-gray-600 underline">Ignorer</button>
                            </div>
                          )}
                        </div>
                      </label>
                      {/* Ligne 2 : frais du livreur */}
                      {coche && (
                        <div className="flex items-center justify-end gap-2 mt-2 pl-8">
                          <span className="text-xs text-gray-500">Frais livreur</span>
                          <input type="number" inputMode="decimal" value={selected[o.id]}
                            onChange={e => setSelected(prev => ({ ...prev, [o.id]: Number(e.target.value) }))}
                            className="border border-gray-300 rounded-lg px-2 py-1 text-sm w-20 text-center font-semibold bg-white" />
                          <span className="text-xs text-gray-500">DH</span>
                          {autoFrais !== null
                            ? <span className="text-xs text-green-600" title={o.echange ? 'Tarif échange auto-détecté' : 'Frais auto-détecté'}>{o.echange ? '⇄' : '✓'}</span>
                            /* Ville absente du tarif du livreur : sans ce
                               signal, le frais restait à 0 sans que rien ne
                               l'indique, et la marge du colis était fausse. */
                            : <span className="text-xs text-amber-500" title={`Ville « ${o.recipient?.city || '—'} » absente du tarif de ce livreur — saisissez le frais à la main`}>⚠</span>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Summary */}
          {selOrders.length > 0 && (() => {
            const nLivre = selOrders.filter(o => o.status === 'livre').length;
            return (
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <div className="grid grid-cols-2 divide-x divide-gray-200 bg-gray-50">
                  <div className="px-3 py-2.5">
                    <p className="text-[11px] text-gray-500">Livrés</p>
                    <p className="text-base font-bold text-green-700">{nLivre} colis</p>
                  </div>
                  <div className="px-3 py-2.5">
                    <p className="text-[11px] text-gray-500">Refusés / Annulés</p>
                    <p className="text-base font-bold text-red-600">{selOrders.length - nLivre} colis</p>
                  </div>
                </div>
                <div className="px-3 py-2.5 space-y-1.5 text-sm border-t border-gray-200">
                  <div className="flex justify-between"><span className="text-gray-500">Encaissé (livrés)</span><span className="font-semibold text-gray-800 tabular-nums">{fmt(totalLivre)} DH</span></div>
                  <div className="flex justify-between"><span className="text-gray-500">Frais du livreur</span><span className="font-semibold text-red-600 tabular-nums">− {fmt(totalFrais)} DH</span></div>
                </div>
                <div className="px-3 py-3 flex justify-between items-center bg-blue-50 border-t border-blue-100">
                  <span className="text-sm font-bold text-blue-900">Net à recevoir</span>
                  <span className="text-xl font-bold text-blue-700 tabular-nums">{fmt(totalNet)} DH</span>
                </div>
              </div>
            );
          })()}
        </div>

        <div className="flex justify-end gap-3 px-4 sm:px-6 py-4 border-t">
          <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50">Annuler</button>
          <button onClick={create} disabled={!selOrders.length || creating}
            className="flex-1 sm:flex-none px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-semibold hover:bg-green-700 disabled:opacity-40">
            {creating ? 'Création…' : `Créer la facture (${selOrders.length} colis)`}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Main FacturesPage ─── */
/* Mois d'une facture (« 2026-10 ») d'après sa date de création « jj/mm/aaaa hh:mm »,
   ou à défaut d'après sa référence FCT-AAAAMMJJ-xxxx. */
function moisFacture(f) {
  const d = /(\d{2})\/(\d{2})\/(\d{4})/.exec(f.dateCreation || '');
  if (d) return `${d[3]}-${d[2]}`;
  const r = /FCT-(\d{4})(\d{2})/.exec(f.ref || '');
  return r ? `${r[1]}-${r[2]}` : 'inconnu';
}

function libelleMois(cle) {
  if (cle === 'inconnu') return 'Date inconnue';
  const [a, m] = cle.split('-').map(Number);
  const txt = new Date(a, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}
export default function FacturesPage({ orders, setOrders = null, livreurLie = null }) {
  // Compte livreur : ses factures seulement, en lecture.
  const lectureSeule = !!livreurLie;
  // Ses factures viennent du serveur, déjà filtrées (il ne lit pas les réglages de l'équipe).
  useEffect(() => {
    if (!livreurLie) return;
    supabase.rpc('factures_du_livreur').then(({ data, error }) => {
      if (!error && Array.isArray(data)) setFactures(data);
    });
  }, [livreurLie]);
  const toast = useToast();
  const [factures, setFactures] = useState(() => loadFactures());
  const [newOpen, setNewOpen] = useState(false);
  const [ozonOpen, setOzonOpen] = useState(false);

  useEffect(() => {
    loadFacturesRemote().then(remote => {
      if (Array.isArray(remote)) setFactures(remote);
    });
    // Toute écriture (ici ou synchro) republie la liste fusionnée.
    const surMaj = (e) => { if (Array.isArray(e.detail)) setFactures(e.detail); };
    window.addEventListener('factures:maj', surMaj);
    // Retour sur l'application : relire le cloud (facture créée sur un autre téléphone).
    const surVisible = () => { if (document.visibilityState === 'visible') loadFacturesRemote(); };
    document.addEventListener('visibilitychange', surVisible);
    cloudGet('livreurs').then(remote => {
      if (Array.isArray(remote) && remote.length) {
        localStorage.setItem('livreurs', JSON.stringify(remote));
        remote.forEach(l => {
          cloudGet(`frais_${l.id}`).then(frais => {
            if (Array.isArray(frais) && frais.length) localStorage.setItem(`frais_${l.id}`, JSON.stringify(frais));
          });
        });
      }
    });

    let currentUserId = null;
    supabase.auth.getUser().then(({ data }) => { currentUserId = data?.user?.id || null; });

    const channel = supabase
      .channel('settings-factures')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'settings',
        filter: 'key=eq.victoury_factures',
      }, (payload) => {
        const row = payload.new;
        if (currentUserId && row?.user_id && row.user_id !== currentUserId) return;
        const val = row?.value;
        if (Array.isArray(val)) {
          const clean = fusionnerFactures(val, loadFactures(), lireSupprimees());
          setFactures(clean);
          localStorage.setItem('victoury_factures', JSON.stringify(clean));
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('factures:maj', surMaj);
      document.removeEventListener('visibilitychange', surVisible);
    };
  }, []);
  const [detail, setDetail] = useState(null);
  const [filterLivreur, setFilterLivreur] = useState('');
  const [filterStatut, setFilterStatut] = useState('');
  const [notes, setNotes] = useState({});


  const livreurs = [...new Set(factures.filter(f => !livreurLie || memeLivreur(f.livreur, livreurLie)).map(f => f.livreur).filter(Boolean))];

  const filtered = useMemo(() => factures.filter(f => {
    if (livreurLie && !memeLivreur(f.livreur, livreurLie)) return false;
    const matchL = !filterLivreur || f.livreur === filterLivreur;
    const matchS = !filterStatut || f.statut === filterStatut;
    return matchL && matchS;
  }), [factures, filterLivreur, filterStatut, livreurLie]);

  // Un dossier par mois, le plus récent en haut
  const groupes = useMemo(() => {
    const map = new Map();
    filtered.forEach(f => {
      const k = moisFacture(f);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(f);
    });
    return [...map.entries()]
      .sort(([a], [b]) => (a === 'inconnu') - (b === 'inconnu') || b.localeCompare(a))
      .map(([key, list]) => ({
        key,
        // Dans chaque mois : la facture la plus récente en haut.
        list: [...list].sort((a, b) => tsFacture(b) - tsFacture(a)),
        totalNet: list.reduce((s, f) => s + (Number(f.totalNet) || 0), 0),
        nbCom: list.reduce((s, f) => s + (f.colis?.length || 0), 0),
        nonVersees: list.filter(f => f.statut !== 'paye').length,
      }));
  }, [filtered]);

  // Seul le mois le plus récent est ouvert par défaut
  const [bascules, setBascules] = useState({});
  const estOuvert = (k) => bascules[k] ?? (k === groupes[0]?.key);
  const basculer = (k) => setBascules(p => ({ ...p, [k]: !estOuvert(k) }));

  function enteteDossier(g) {
    const ouvert = estOuvert(g.key);
    return (
      <button onClick={() => basculer(g.key)}
        className="w-full flex items-center gap-2 px-4 py-2.5 bg-amber-50 hover:bg-amber-100 border-b border-amber-100 text-left">
        {ouvert ? <ChevronDown size={14} className="text-amber-700" /> : <ChevronRight size={14} className="text-amber-700" />}
        {ouvert ? <FolderOpen size={16} className="text-amber-600" /> : <Folder size={16} className="text-amber-600" />}
        <span className="font-bold text-gray-800 text-sm">{libelleMois(g.key)}</span>
        <span className="text-xs text-gray-500">· {g.list.length} facture{g.list.length > 1 ? 's' : ''} · {g.nbCom} com.</span>
        {g.nonVersees > 0 && (
          <span className="text-xs font-semibold text-orange-600 bg-orange-100 rounded-full px-2 py-0.5">{g.nonVersees} non versée{g.nonVersees > 1 ? 's' : ''}</span>
        )}
        <span className="ml-auto font-bold text-green-700 text-sm">{fmt(g.totalNet)} DH</span>
      </button>
    );
  }

  function updateFacture(updated) {
    if (lectureSeule) return;
    updated = { ...updated, majLe: Date.now() };
    setFactures(prev => {
      const list = prev.map(f => f.id === updated.id ? updated : f);
      saveFactures(list);
      return list;
    });
    if (detail?.id === updated.id) setDetail(updated);
  }

  function toggleCloture(f) {
    updateFacture({ ...f, locked: !f.locked, statut: !f.locked ? 'cloture' : 'en_attente' });
  }
  function toggleVerse(f) {
    if (f.statut === 'paye') {
      updateFacture({ ...f, statut: 'en_attente', locked: false, datePaiement: null });
    } else {
      updateFacture({ ...f, statut: 'paye', locked: true, datePaiement: nowTs() });
    }
  }
  function del(id) {
    if (lectureSeule) return;
    if (!window.confirm('Supprimer cette facture ?')) return;
    setFactures(prev => {
      const list = prev.filter(f => f.id !== id);
      supprimerFacture(id, list);
      return list;
    });
    if (detail?.id === id) setDetail(null);
  }
  function reset() { setFilterLivreur(''); setFilterStatut(''); }


  const selCls = 'border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-300';

  /* ── Detail view ── */
  if (detail) {
    const current = factures.find(f => f.id === detail.id) || detail;
    return (
      <FactureDetail
        facture={current}
        onBack={() => setDetail(null)}
        onUpdate={updateFacture}
        onDelete={(id) => { del(id); setDetail(null); }}
        orders={orders}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b px-6 py-4">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-gray-800">Liste des Factures</h1>
            <p className="text-xs text-gray-500 mt-0.5">Gestion des factures des livreurs</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {!lectureSeule && <button onClick={() => setOzonOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-gray-900 text-white rounded-lg text-sm font-semibold hover:bg-black">
              <FileUp size={14} /> Facture Ozon (PDF)
            </button>}
            {!lectureSeule && <button onClick={() => setNewOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700">
              <Plus size={14} /> Nouvelle facture
            </button>}
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Livreur :</label>
            <select value={filterLivreur} onChange={e => setFilterLivreur(e.target.value)} className={selCls}>
              <option value="">Tous</option>
              {livreurs.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Statut :</label>
            <select value={filterStatut} onChange={e => setFilterStatut(e.target.value)} className={selCls}>
              <option value="">Tous</option>
              <option value="en_attente">Ouvert</option>
              <option value="paye">Versé</option>
              <option value="cloture">Clôturé</option>
            </select>
          </div>
          <div className="flex gap-2 ml-2">
            <button onClick={reset} className="flex items-center gap-1.5 px-4 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50">
              <RefreshCw size={13} /> Réinitialiser
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {/* Mobile card view */}
        <div className="md:hidden">
          {filtered.length === 0 && (
            <div className="py-16 text-center text-gray-400 flex flex-col items-center gap-2">
              <svg className="w-10 h-10 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" /></svg>
              <span className="text-sm">Aucune facture trouvée</span>
            </div>
          )}
          {groupes.map(g => (
            <div key={g.key} className="mb-2">
              {enteteDossier(g)}
              <div className="pt-3">
              {estOuvert(g.key) && g.list.map(f => (
            <div key={f.id} className="bg-white border border-gray-200 rounded-lg p-4 mb-3 mx-4">
              {/* Top row: ref + statut */}
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-xs font-bold text-gray-700">{f.ref}</span>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${STATUT_STYLE[f.statut]}`}>
                  {STATUT_LABEL[f.statut]}
                </span>
              </div>
              {/* Livreur */}
              <div className="text-sm text-gray-700 mb-2">{f.livreur || '—'}</div>
              {/* Total Net */}
              <div className="font-bold text-green-700 mb-3">{fmt(f.totalNet)} DH</div>
              {/* Bottom row: toggles + actions */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-gray-500">Clôturé</span>
                    <button onClick={() => toggleCloture(f)} className="focus:outline-none">
                      {f.locked
                        ? <div className="w-10 h-5 bg-blue-500 rounded-full flex items-center justify-end px-0.5"><div className="w-4 h-4 bg-white rounded-full shadow" /></div>
                        : <div className="w-10 h-5 bg-gray-300 rounded-full flex items-center px-0.5"><div className="w-4 h-4 bg-white rounded-full shadow" /></div>}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-gray-500">Versé</span>
                    <button onClick={() => toggleVerse(f)} className="focus:outline-none">
                      {f.statut === 'paye'
                        ? <div className="w-10 h-5 bg-green-500 rounded-full flex items-center justify-end px-0.5"><div className="w-4 h-4 bg-white rounded-full shadow" /></div>
                        : <div className="w-10 h-5 bg-gray-300 rounded-full flex items-center px-0.5"><div className="w-4 h-4 bg-white rounded-full shadow" /></div>}
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => setDetail(f)} title="Voir détail" aria-label="Voir détail"
                    className="p-1.5 rounded bg-blue-50 text-blue-600 hover:bg-blue-100"><Eye size={13} /></button>
                  <button onClick={() => printFacture(f, toast)} title="PDF" aria-label="Imprimer"
                    className="p-1.5 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"><Printer size={13} /></button>
                  {!f.locked && (
                    <button onClick={() => del(f.id)} title="Supprimer" aria-label="Supprimer"
                      className="p-1.5 rounded bg-red-50 text-red-500 hover:bg-red-100"><Trash2 size={13} /></button>
                  )}
                </div>
              </div>
            </div>
          ))}
              </div>
            </div>
          ))}
        </div>
        {/* Desktop table */}
        <div className="hidden md:block">
        <table className="w-full text-sm border-collapse">
          <thead className="bg-white border-b border-gray-200 sticky top-0 z-10">
            <tr>
              {['Numéro','Livreur','Date création','Statut','Nb. com.','Total Brut','Total Frais','Total Net','Clôturé','Versé','Note','Actions'].map(h => (
                <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-600 whitespace-nowrap border-b border-gray-100">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={12} className="py-16 text-center text-gray-400">
                <div className="flex flex-col items-center gap-2">
                  <svg className="w-10 h-10 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" /></svg>
                  <span className="text-sm">Aucune facture trouvée</span>
                </div>
              </td></tr>
            )}
            {groupes.map(g => (
              <React.Fragment key={g.key}>
              <tr><td colSpan={12} className="p-0">{enteteDossier(g)}</td></tr>
              {estOuvert(g.key) && g.list.map(f => (
              <tr key={f.id} className="bg-white border-b border-gray-100 hover:bg-gray-50 transition">
                {/* Numéro */}
                <td className="px-4 py-3">
                  <span className="font-mono text-xs font-bold text-gray-700">{f.ref}</span>
                </td>
                {/* Livreur */}
                <td className="px-4 py-3 text-sm text-gray-700">{f.livreur || '—'}</td>
                {/* Date */}
                <td className="px-4 py-3 text-xs text-gray-500">{f.dateCreation}</td>
                {/* Statut */}
                <td className="px-4 py-3">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold ${STATUT_STYLE[f.statut]}`}>
                    {STATUT_LABEL[f.statut]}
                  </span>
                </td>
                {/* Nb. com. */}
                <td className="px-4 py-3 font-bold text-gray-800 text-center">{f.colis.length}</td>
                {/* Total Brut */}
                <td className="px-4 py-3 text-sm text-gray-700">{fmt(f.totalLivre)} DH</td>
                {/* Total Frais */}
                <td className="px-4 py-3 text-sm text-red-500">{fmt(f.totalFrais)} DH</td>
                {/* Total Net */}
                <td className="px-4 py-3 font-bold text-green-700">{fmt(f.totalNet)} DH</td>
                {/* Clôturé toggle */}
                <td className="px-4 py-3">
                  <button onClick={() => toggleCloture(f)} className="focus:outline-none">
                    {f.locked
                      ? <div className="w-10 h-5 bg-blue-500 rounded-full flex items-center justify-end px-0.5"><div className="w-4 h-4 bg-white rounded-full shadow" /></div>
                      : <div className="w-10 h-5 bg-gray-300 rounded-full flex items-center px-0.5"><div className="w-4 h-4 bg-white rounded-full shadow" /></div>}
                  </button>
                </td>
                {/* Versé toggle */}
                <td className="px-4 py-3">
                  <button onClick={() => toggleVerse(f)} className="focus:outline-none">
                    {f.statut === 'paye'
                      ? <div className="w-10 h-5 bg-green-500 rounded-full flex items-center justify-end px-0.5"><div className="w-4 h-4 bg-white rounded-full shadow" /></div>
                      : <div className="w-10 h-5 bg-gray-300 rounded-full flex items-center px-0.5"><div className="w-4 h-4 bg-white rounded-full shadow" /></div>}
                  </button>
                </td>
                {/* Note */}
                <td className="px-4 py-3">
                  <input
                    value={notes[f.id] ?? (f.note || '')}
                    onChange={e => setNotes(p => ({ ...p, [f.id]: e.target.value }))}
                    onBlur={e => { updateFacture({ ...f, note: e.target.value }); }}
                    placeholder="+ Ajouter note"
                    className="text-xs border border-gray-200 rounded px-2 py-1 w-32 focus:outline-none focus:ring-1 focus:ring-blue-300 text-gray-600 placeholder-gray-400"
                  />
                </td>
                {/* Actions */}
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => setDetail(f)} title="Voir détail" aria-label="Voir détail"
                      className="p-1.5 rounded bg-blue-50 text-blue-600 hover:bg-blue-100"><Eye size={13} /></button>
                    <button onClick={() => printFacture(f, toast)} title="PDF" aria-label="Imprimer"
                      className="p-1.5 rounded bg-gray-100 text-gray-600 hover:bg-gray-200"><Printer size={13} /></button>
                    {!f.locked && (
                      <button onClick={() => del(f.id)} title="Supprimer" aria-label="Supprimer"
                        className="p-1.5 rounded bg-red-50 text-red-500 hover:bg-red-100"><Trash2 size={13} /></button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {ozonOpen && (
        <ImportOzonModal orders={orders} setOrders={setOrders} onClose={() => setOzonOpen(false)} onCreated={setFactures} />
      )}

      {newOpen && (
        <NewFactureModal orders={(() => {
          // Déjà facturées : exclues, sauf celles facturées « Annulé/Refusé »
          // puis livrées (à refacturer) — la modale les signale elle-même.
          const parCmd = facturesParCommande(factures);
          return orders.filter(o => !parCmd.has(o.id) || aRefacturer(o, parCmd.get(o.id)));
        })()} onClose={() => setNewOpen(false)} onCreated={setFactures} />
      )}
    </div>
  );
}
