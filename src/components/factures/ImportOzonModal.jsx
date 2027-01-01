import React, { useEffect, useMemo, useState } from 'react';
import { X, FileUp, AlertTriangle, ChevronDown } from 'lucide-react';
import { lireLignesOzon, lireTotauxOzon, rapprocher } from '../../lib/factureOzon';
import { loadFactures, saveFactures, nextRef, statusLabel, facturesParCommande, aRefacturer } from '../../data/factures';
import { findCityRow, feeFromRow } from '../../lib/cityMatch';
import { recordHistory } from '../../lib/orderHistory';
import { supabase } from '../../lib/supabase';
import { fmtDate } from '../../lib/dateUtils';
import { useToast } from '../Toast';
import { getLiveStatus } from '../../data/statuses';

const libelle = (v) => getLiveStatus(v)?.label || statusLabel(v);

/* Importer la facture PDF d'Ozon Express : chaque ligne est retrouvée dans
 * les commandes (code VI…, sinon téléphone), son statut est mis à jour
 * (Livré / Refusé…), et une facture est créée avec les montants d'Ozon.
 * Les écarts (prix encaissé ≠ prix de la commande, frais ≠ tarif) sont
 * montrés AVANT la création, pour réclamer à Ozon s'il y a une erreur. */

const fmt = (n) => Number(n || 0).toFixed(2);

async function lirePdf(fichier) {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const tc = await p.getTextContent();
    pages.push(tc.items.filter(it => 'str' in it).map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width })));
  }
  return pages;
}

function livreurOzon() {
  try {
    const list = JSON.parse(localStorage.getItem('livreurs') || '[]');
    return list.find(l => l.isOzone) || list.find(l => /ozon/i.test(l.nom || '')) || null;
  } catch { return null; }
}

function fraisTarif(liv, ville, statut) {
  if (!liv) return null;
  try {
    const liste = JSON.parse(localStorage.getItem(`frais_${liv.id}`) || '[]');
    return feeFromRow(findCityRow(liste, ville), statut, statut === 'change');
  } catch { return null; }
}

const STATUT_STYLE = {
  livre: { pastille: 'bg-green-600 text-white', bord: 'border-s-green-500' },
  refuse: { pastille: 'bg-red-600 text-white', bord: 'border-s-red-500' },
  annule: { pastille: 'bg-orange-500 text-white', bord: 'border-s-orange-400' },
  change: { pastille: 'bg-amber-500 text-white', bord: 'border-s-amber-400' },
};

function Puce({ ton, children }) {
  const t = { bleu: 'bg-blue-50 text-blue-700 border-blue-200', vert: 'bg-green-50 text-green-700 border-green-200',
    orange: 'bg-amber-50 text-amber-800 border-amber-200', rouge: 'bg-red-50 text-red-700 border-red-200',
    gris: 'bg-gray-100 text-gray-600 border-gray-200' }[ton];
  return <span className={`inline-flex items-center gap-1 text-[11px] font-semibold border rounded-full px-2 py-0.5 ${t}`}>{children}</span>;
}

/* Une ligne de la facture Ozon, en carte lisible sur téléphone. */
const CarteLigne = React.memo(function CarteLigne({ r, coche, onToggle }) {
  const { ligne: l, commande: o } = r;
  const ok = !!(o && l.statut);
  const st = STATUT_STYLE[l.statut] || { pastille: 'bg-gray-500 text-white', bord: 'border-s-gray-300' };
  return (
    <label className={`block rounded-xl border border-s-4 ${st.bord} bg-white shadow-sm px-3 py-2.5
      ${coche ? 'ring-2 ring-blue-300' : ''} ${ok ? 'cursor-pointer' : ''}`}>
      <div className="flex items-center gap-2.5">
        <input type="checkbox" className="w-5 h-5 shrink-0 accent-blue-600" disabled={!ok} checked={coche} onChange={onToggle} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[15px] font-bold text-gray-900">{l.code}</span>
            <span className={`text-[11px] font-bold rounded-full px-2.5 py-0.5 ${st.pastille}`}>{l.statutTexte || '?'}</span>
          </div>
          <p className="text-xs text-gray-500 truncate mt-0.5">
            {o ? (o.recipient?.name || '—') : l.telephone} · {l.ville}{o && o.id !== l.code ? ` · ${o.id}` : ''}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-3 mt-2 rounded-lg bg-gray-50 border border-gray-100 text-center divide-x divide-gray-200">
        <div className="py-1.5"><p className="text-[10px] text-gray-500">Encaissé</p><p className="text-sm font-bold tabular-nums text-gray-900">{fmt(l.crbt)}</p></div>
        <div className="py-1.5"><p className="text-[10px] text-gray-500">Frais</p><p className="text-sm font-bold tabular-nums text-red-600">−{fmt(l.frais)}</p></div>
        <div className="py-1.5"><p className="text-[10px] text-gray-500">Net</p><p className={`text-sm font-bold tabular-nums ${l.total < 0 ? 'text-red-600' : 'text-green-700'}`}>{fmt(l.total)}</p></div>
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {!o && <Puce ton="rouge">❓ Introuvable · {l.telephone || 'sans téléphone'}</Puce>}
        {o && r.par === 'telephone' && <Puce ton={r.douteux ? 'orange' : 'gris'}>📞 Par téléphone{r.douteux ? ' · à vérifier' : ''}</Puce>}
        {o && l.statut && o.status !== l.statut && <Puce ton="bleu">{libelle(o.status)} → {libelle(l.statut)}</Puce>}
        {o && l.statut && o.status === l.statut && <Puce ton="vert">✓ Statut déjà bon</Puce>}
        {r.ecartPrix !== 0 && <Puce ton="orange">💰 Commande {fmt(o.price)} · Ozon {fmt(l.crbt)}</Puce>}
        {r.ecartFrais !== 0 && <Puce ton="orange">🚚 Tarif {fmt(r.tarif)} · Ozon {fmt(l.frais)}</Puce>}
        {r.deja && <Puce ton="gris">🧾 {r.deja.map(e => e.ref).join(', ')}</Puce>}
        {o && !l.statut && <Puce ton="rouge">Statut « {l.statutTexte} » inconnu</Puce>}
      </div>
    </label>
  );
});

export default function ImportOzonModal({ orders, setOrders, onClose, onCreated }) {
  const toast = useToast();
  const [etat, setEtat] = useState('choix'); // choix | lecture | revue
  const [nomFichier, setNomFichier] = useState('');
  const [lignes, setLignes] = useState([]);
  const [totaux, setTotaux] = useState(null);
  const [coches, setCoches] = useState({});
  const [creation, setCreation] = useState(false);
  const [email, setEmail] = useState(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setEmail(data?.user?.email || null)).catch(() => {}); }, []);

  const liv = useMemo(livreurOzon, []);
  const parCommande = useMemo(() => { try { return facturesParCommande(loadFactures()); } catch { return new Map(); } }, []);

  const rap = useMemo(() => rapprocher(lignes, orders).map((r, i) => {
    const o = r.commande;
    const deja = o && parCommande.has(o.id) && !aRefacturer(o, parCommande.get(o.id)) ? parCommande.get(o.id) : null;
    const tarif = o && r.ligne.statut ? fraisTarif(liv, r.ligne.ville || o.recipient?.city, r.ligne.statut) : null;
    return { ...r, i, deja, tarif, ecartFrais: tarif != null ? r.ligne.frais - tarif : 0 };
  }), [lignes, orders, parCommande, liv]);

  async function choisir(f) {
    if (!f) return;
    setNomFichier(f.name);
    setEtat('lecture');
    try {
      const pages = await lirePdf(f);
      const l = lireLignesOzon(pages);
      if (!l.length) {
        toast.error('Aucune ligne trouvée dans ce PDF. Est-ce bien une facture Ozon ?');
        setEtat('choix');
        return;
      }
      setLignes(l);
      setTotaux(lireTotauxOzon(pages));
      setEtat('revue');
    } catch (e) {
      console.error(e);
      toast.error('Lecture du PDF impossible');
      setEtat('choix');
    }
  }

  // Cochées par défaut : trouvées, statut compris, pas déjà facturées.
  useEffect(() => {
    const c = {};
    rap.forEach(r => { if (r.commande && r.ligne.statut && !r.deja) c[r.i] = true; });
    setCoches(c);
  }, [rap]);

  const choisies = rap.filter(r => coches[r.i]);
  const nonTrouvees = rap.filter(r => !r.commande);
  const dejaFacturees = rap.filter(r => r.commande && r.deja);
  const aFacturer = rap.filter(r => r.commande && !r.deja);
  const aChanger = choisies.filter(r => r.commande.status !== r.ligne.statut);
  const ecartsPrix = rap.filter(r => r.commande && r.ecartPrix !== 0);
  const ecartsFrais = rap.filter(r => r.commande && r.ecartFrais !== 0);
  const totalLivre = choisies.filter(r => r.ligne.statut === 'livre').reduce((s, r) => s + r.ligne.crbt, 0);
  const totalFrais = choisies.reduce((s, r) => s + r.ligne.frais, 0);
  const totalNet = totalLivre - totalFrais;
  const totalOzon = lignes.reduce((s, l) => s + l.total, 0);

  // Mois de la facture : date de livraison la plus récente du PDF.
  const aujourdhui = fmtDate(new Date()).slice(0, 10);
  const derniere = lignes.map(l => l.dateLivraison).filter(Boolean).sort().pop();

  async function creer() {
    if (!choisies.length || creation) return;
    setCreation(true);
    const ref = await nextRef();
    const dateCreation = derniere
      ? `${derniere.slice(8, 10)}/${derniere.slice(5, 7)}/${derniere.slice(0, 4)} 23:59`
      : `${aujourdhui} 23:59`;
    const facture = {
      id: `${ref}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      ref,
      dateCreation,
      datePaiement: null,
      statut: 'en_attente',
      livreur: liv?.nom || 'Ozon Express',
      source: 'ozon_pdf',
      fichierOzon: nomFichier,
      totauxOzon: totaux,
      colis: choisies.map(({ ligne: l, commande: o, tarif }) => ({
        orderId: o.id,
        status: l.statut,
        echange: l.statut === 'change' || !!o.echange,
        // Montants d'Ozon : c'est ce qu'ils doivent réellement.
        prix: l.crbt,
        fraisLivraison: l.frais,
        prixApp: o.price || 0,
        fraisTarif: tarif,
        codeOzon: l.code,
        recipient: o.recipient?.name,
        city: l.ville || o.recipient?.city,
        phone: o.recipient?.phone || l.telephone,
        product: o.product?.name || '',
        date: l.dateLivraison || o.dateUpdated || o.dateAdded || '',
      })),
      totalLivre,
      totalFrais,
      totalNet,
      locked: false,
      majLe: Date.now(),
    };
    // Refacturées (d'abord facturées Annulé, puis livrées) : l'ancien frais passe à 0.
    const refacturees = new Set(choisies.filter(r => parCommande.has(r.commande.id)).map(r => r.commande.id));
    const anciennes = loadFactures().map(f => {
      if (!(f.colis || []).some(c => refacturees.has(c.orderId))) return f;
      const colis = f.colis.map(c => (refacturees.has(c.orderId) ? { ...c, fraisLivraison: 0, refactureDans: ref } : c));
      const tf = colis.reduce((t, c) => t + (c.fraisLivraison || 0), 0);
      const tl = colis.filter(c => c.status === 'livre').reduce((t, c) => t + (c.prix || 0), 0);
      return { ...f, colis, totalFrais: tf, totalNet: tl - tf, majLe: Date.now() };
    });
    const liste = [...anciennes, facture];
    saveFactures(liste);

    // Statuts : ce que dit Ozon devient le statut de la commande.
    if (setOrders && aChanger.length) {
      const nouveau = new Map(aChanger.map(r => [r.commande.id, r.ligne.statut]));
      aChanger.forEach(r => recordHistory(r.commande.id, r.ligne.statut, email, r.commande.status, `Facture Ozon ${ref}`));
      setOrders(prev => prev.map(o => (nouveau.has(o.id) ? { ...o, status: nouveau.get(o.id) } : o)));
    }
    toast.success(`Facture ${ref} créée : ${choisies.length} colis${aChanger.length ? `, ${aChanger.length} statut(s) mis à jour` : ''}`);
    onCreated(liste);
    onClose();
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3" role="dialog" aria-modal="true"
      onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h2 className="font-bold text-gray-800 text-lg">Importer une facture Ozon</h2>
          <button onClick={onClose} aria-label="Fermer"><X size={16} className="text-gray-400" /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {etat !== 'revue' && (
            <label className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-xl py-10 cursor-pointer
              ${etat === 'lecture' ? 'border-blue-300 bg-blue-50' : 'border-gray-300 hover:bg-gray-50'}`}>
              <FileUp size={32} className="text-blue-600" />
              <span className="font-semibold text-gray-800">{etat === 'lecture' ? `Lecture de ${nomFichier}…` : 'Choisir le PDF de la facture Ozon'}</span>
              <span className="text-xs text-gray-500 text-center px-6">Le système retrouve chaque colis (code VI… ou téléphone), met son statut à jour et calcule la facture comme Ozon.</span>
              <input type="file" accept="application/pdf,.pdf" hidden disabled={etat === 'lecture'} onChange={e => choisir(e.target.files?.[0])} />
            </label>
          )}

          {etat === 'revue' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-gray-50 border p-2"><p className="text-[11px] text-gray-500">Lignes Ozon</p><p className="text-lg font-bold">{lignes.length}</p></div>
                <div className="rounded-xl bg-green-50 border border-green-200 p-2"><p className="text-[11px] text-green-700">Retrouvées</p><p className="text-lg font-bold text-green-700">{rap.length - nonTrouvees.length}</p></div>
                <div className={`rounded-xl border p-2 ${nonTrouvees.length ? 'bg-red-50 border-red-200' : 'bg-gray-50'}`}><p className="text-[11px] text-red-700">Introuvables</p><p className="text-lg font-bold text-red-700">{nonTrouvees.length}</p></div>
                <div className="rounded-xl bg-blue-50 border border-blue-200 p-2"><p className="text-[11px] text-blue-700">Statuts à mettre</p><p className="text-lg font-bold text-blue-700">{aChanger.length}</p></div>
              </div>

              {(ecartsPrix.length > 0 || ecartsFrais.length > 0 || nonTrouvees.length > 0) && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 space-y-1">
                  <p className="font-bold flex items-center gap-1"><AlertTriangle size={14} /> À vérifier avec Ozon</p>
                  {ecartsPrix.length > 0 && <p>💰 <b>{ecartsPrix.length}</b> colis encaissés à un autre prix que la commande (total {fmt(ecartsPrix.reduce((s, r) => s + r.ecartPrix, 0))} DH).</p>}
                  {ecartsFrais.length > 0 && <p>🚚 <b>{ecartsFrais.length}</b> frais différents de ton tarif Ozon (total {fmt(ecartsFrais.reduce((s, r) => s + r.ecartFrais, 0))} DH).</p>}
                  {nonTrouvees.length > 0 && <p>❓ <b>{nonTrouvees.length}</b> colis facturés par Ozon mais introuvables dans l'app.</p>}
                </div>
              )}

              {[
                { cle: 'nouvelles', titre: '🧾 À facturer', liste: aFacturer, ouvert: true },
                { cle: 'introuvables', titre: '❓ Introuvables dans l\'app', liste: nonTrouvees, ouvert: true },
                { cle: 'deja', titre: '✅ Déjà facturées', liste: dejaFacturees, ouvert: false },
              ].filter(g => g.liste.length).map(g => (
                <details key={g.cle} open={g.ouvert} className="group rounded-xl border border-gray-200 bg-gray-50/60 overflow-hidden">
                  <summary className="flex items-center justify-between px-3 py-2.5 cursor-pointer select-none list-none">
                    <span className="text-sm font-bold text-gray-800">{g.titre} <span className="text-gray-400 font-semibold">({g.liste.length})</span></span>
                    <ChevronDown size={16} className="text-gray-400 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="p-2 space-y-2">
                    {g.liste.map(r => <CarteLigne key={r.i} r={r} coche={!!coches[r.i]} onToggle={() => setCoches(c => ({ ...c, [r.i]: !c[r.i] }))} />)}
                  </div>
                </details>
              ))}

              <div className="border border-gray-200 rounded-xl overflow-hidden text-sm">
                <div className="px-3 py-2.5 space-y-1.5">
                  <div className="flex justify-between"><span className="text-gray-500">Encaissé (livrés)</span><span className="font-semibold tabular-nums">{fmt(totalLivre)} DH</span></div>
                  <div className="flex justify-between"><span className="text-gray-500">Frais Ozon</span><span className="font-semibold text-red-600 tabular-nums">− {fmt(totalFrais)} DH</span></div>
                </div>
                <div className="px-3 py-3 flex justify-between items-center bg-blue-50 border-t border-blue-100">
                  <span className="font-bold text-blue-900">Net à recevoir</span>
                  <span className="text-xl font-bold text-blue-700 tabular-nums">{fmt(totalNet)} DH</span>
                </div>
                <div className="px-3 py-2 text-xs text-gray-600 border-t flex justify-between">
                  <span>Somme des lignes du PDF{totaux?.totalNet != null ? ` · « Total Net » Ozon ${fmt(totaux.totalNet)} DH` : ''}</span>
                  <span className="font-semibold tabular-nums">{fmt(totalOzon)} DH</span>
                </div>
                {totaux?.totalNet != null && Math.abs(totaux.totalNet - totalOzon) > 0.5 && (
                  <div className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border-t border-red-100">
                    ⚠️ Le « Total Net » d'Ozon ({fmt(totaux.totalNet)} DH) ne correspond pas à la somme de ses lignes ({fmt(totalOzon)} DH) : écart de {fmt(totaux.totalNet - totalOzon)} DH.
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end gap-3 px-4 sm:px-5 py-4 border-t">
          {etat === 'revue' && <button onClick={() => { setEtat('choix'); setLignes([]); }} className="px-3 py-2 text-sm text-gray-600 underline">Autre PDF</button>}
          <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50">Annuler</button>
          <button onClick={creer} disabled={etat !== 'revue' || !choisies.length || creation}
            className="flex-1 sm:flex-none px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-semibold hover:bg-green-700 disabled:opacity-40">
            {creation ? 'Création…' : `Créer la facture (${choisies.length} colis)`}
          </button>
        </div>
      </div>
    </div>
  );
}
