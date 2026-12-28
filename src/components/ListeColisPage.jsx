import { recupererLivreurOzon } from '../lib/ozonLivreur';
import { telephoneWhatsApp, numeroWaMe } from '../lib/telephoneWhatsApp';
import { usePermissions } from '../lib/permissions';
import { messageLivreur } from '../lib/espaceLivreur';
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import useDebounce from '../hooks/useDebounce';
import { supabase } from '../lib/supabase';
import Pagination, { paginate } from './Pagination';
import { Search, X, ChevronDown, Check, Trash2, Phone, Pencil, Truck, User, Package, MapPin, Download, Printer, BookmarkPlus, Bookmark, Clock, ScanLine, Copy, RotateCcw, MessageCircle } from 'lucide-react';
import OrderModal from './OrderModal';
import { buildWhatsappMessage } from '../lib/whatsappTemplates';
import { openLabelPage } from './LabelPrint';
import { useStatuses } from '../contexts/StatusContext';
import { cloudGet, cloudSet } from '../lib/cloudSettings';
import PhoneChip, { normalizePhone } from './PhoneChip';
import { getOzonDp } from '../lib/ozonDp';
import { COLIS_PIPELINE } from '../data/colisPipeline';
import { now } from '../lib/dateUtils';
import { useToast } from './Toast';
import Toggle from './Toggle';
import { findOrderByCode } from '../lib/scanUtils';
import DeliveryStatusModal, { DELIVERY_STATUSES } from './colis/DeliveryStatusModal';
import ScanModal from './colis/ScanModal';
import { estRecu, estEchange, estRetourPartiel, articlesEnRetour } from '../lib/colisRetours';
import { couleurProduit } from '../lib/couleurProduit';
import NoteCommande from './orders/NoteCommande';
import { facturesParCommande, aRefacturer, ignorerRefacture, chargerIgnoresRefacture } from '../data/factures';

const STATUS_LABELS_COURTS = { annule: 'Annulé', refuse: 'Refusé', livre: 'Livré', change: 'Changé', retour_recu: 'Retour', pret_retour: 'Retour' };
import { chargerEtapeOzon, lireEtapesCache, ecrireEtapeCache } from '../lib/ozonEtape';
function isLight(hex) {
  if (!hex || hex.length < 7) return true;
  const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
  return (r*299+g*587+b*114)/1000 > 155;
}

// Petit menu déroulant pour un sous-statut booléen (Reçu/Non-reçu, Facturé/Non-facturé).
// Clic → popup avec les 2 options + coche sur l'option active.
function SubStatusDropdown({ active, onChange, activeText, inactiveText, activeClass, inactiveClass }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!open) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  const opts = [
    { v: false, t: inactiveText },
    { v: true, t: activeText },
  ];
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        className={`group inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] pl-2.5 pr-1.5 py-1 rounded-full font-semibold border shadow-sm transition-all hover:shadow ${active ? activeClass : inactiveClass}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-current opacity-80' : 'bg-current opacity-40'}`} />
        {active ? activeText : inactiveText}
        <ChevronDown size={12} className={`shrink-0 opacity-60 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute z-50 mt-1.5 left-0 bg-white border border-gray-100 rounded-xl shadow-2xl min-w-[130px] overflow-hidden p-1 animate-fade-in">
          {opts.map(opt => (
            <button
              key={String(opt.v)}
              onClick={() => { if (opt.v !== active) onChange(); setOpen(false); }}
              className={`w-full flex items-center gap-2 px-2.5 py-2 text-xs rounded-lg text-left transition-colors ${opt.v === active ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              <span className="w-3.5 shrink-0">{opt.v === active && <Check size={13} className="text-blue-600" />}</span>
              {opt.t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Affiche le nom du livreur ; « Ozon Express » est stylé aux couleurs de la marque
// (OZON en noir, EXPRESS en rouge). `variant` : 'badge' (pastille) ou 'inline' (texte).
function LivreurTag({ name, variant = 'badge' }) {
  const n = (name || '').trim();
  if (!n || n === '—') return <span className="text-gray-300 text-xs">—</span>;
  if (/ozon/i.test(n)) {
    const brand = (
      <span className="font-extrabold tracking-tight italic">
        <span className="text-gray-900">OZON</span><span className="text-red-600">EXPRESS</span>
      </span>
    );
    return variant === 'inline'
      ? <span className="text-xs">{brand}</span>
      : <span className="inline-flex items-center text-xs px-2 py-1 rounded bg-white border border-gray-200 shadow-sm">{brand}</span>;
  }
  return variant === 'inline'
    ? <span>{n}</span>
    : <span className="text-xs font-semibold px-2 py-1 rounded bg-amber-100 text-amber-700">{n}</span>;
}

/* ── Status badge (reads live color from États page) ── */
function Badge({ statusKey }) {
  const { getLive } = useStatuses();
  const live = getLive(statusKey);
  const color = live.color || '#6B7280';
  const light = isLight(color);
  return (
    <span
      // Le libellé peut être long (« En Attente Ramassage ») : on l'autorise à passer
      // à la ligne pour qu'il ne déborde jamais sur la colonne Note.
      className="inline-flex items-center px-2.5 py-1 rounded-md text-sm font-semibold leading-tight text-left"
      style={{ backgroundColor: color, color: light ? '#111' : '#fff' }}
    >
      {live.label || statusKey}
    </span>
  );
}

function ColisHistoryModal({ order, onClose }) {
  const [hist, setHist] = useState([]);
  React.useEffect(() => {
    let local = [];
    try { local = JSON.parse(localStorage.getItem(`order_history_${order.id}`) || '[]'); } catch {}
    if (local.length) setHist(local);
    supabase.from('order_history').select('*').eq('order_id', order.id).order('timestamp', { ascending: true })
      .then(({ data }) => {
        if (!data?.length) return;
        const mapped = data.map(r => ({ timestamp: r.timestamp, status: r.status, user: r.user_name }));
        // Fusion : la copie locale porte des détails absents de Supabase
        // (fromStatus, note livreur). On ne l'écrase pas, on complète.
        const key = (h) => `${h.timestamp}|${h.status}`;
        const merged = [...local];
        const seen = new Map(local.map(h => [key(h), h]));
        for (const r of mapped) if (!seen.has(key(r))) { seen.set(key(r), r); merged.push(r); }
        setHist(merged);
        localStorage.setItem(`order_history_${order.id}`, JSON.stringify(merged));
      });
  }, [order.id]);
  const displayHist = hist.length > 0 ? hist : [
    { timestamp: order.dateAdded || '—', status: order.status, user: 'Création' }
  ];
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="bg-white rounded-t-xl sm:rounded-xl shadow-2xl w-full max-w-lg">
        <div className="flex items-start justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="font-bold text-gray-900">Historique du commande</h2>
            <p className="text-xs text-gray-400 mt-0.5">{order.id}</p>
          </div>
          <button onClick={onClose} aria-label="Fermer" className="p-1.5 rounded hover:bg-gray-100"><X size={15} className="text-gray-400" /></button>
        </div>
        <div className="px-6 py-3 bg-gray-50 border-b border-gray-100">
          <p className="text-sm font-semibold text-gray-800">{order.recipient?.name} // {order.recipient?.city} ({order.recipient?.phone})</p>
          <p className="text-xs text-gray-500 mt-0.5">{order.recipient?.address}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-6 py-2 text-left text-xs font-semibold text-gray-500">Date mise à jour</th>
                <th className="px-6 py-2 text-left text-xs font-semibold text-gray-500">État</th>
                <th className="px-6 py-2 text-left text-xs font-semibold text-gray-500">Utilisateur</th>
              </tr>
            </thead>
            <tbody>
              {displayHist.length === 0 && (
                <tr><td colSpan={3} className="px-6 py-6 text-center text-gray-400 text-xs">Aucun historique disponible</td></tr>
              )}
              {[...displayHist].reverse().map((h, i) => (
                <tr key={i} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-6 py-2.5 text-xs text-gray-700">{h.timestamp}</td>
                  <td className="px-6 py-2.5"><Badge statusKey={h.status} /></td>
                  <td className="px-6 py-2.5 text-xs text-gray-700 font-medium">{h.user}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-3 border-t border-gray-100 flex justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">Fermer</button>
        </div>
      </div>
    </div>
  );
}

/* ── Collapsible dark status picker ── */
function StatusPicker({ value, onChange }) {
  const { statuses } = useStatuses();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  // Compte livreur : seulement les statuts qu'il donne sur le terrain.
  const { livreurLie } = usePermissions();
  const sorted = [...statuses].filter(s => s.showInColis !== false)
    .filter(s => !livreurLie || STATUTS_LIVREUR.includes(s.value))
    .sort((a, b) => a.order - b.order);
  const current = statuses.find(s => s.value === value);

  useEffect(() => {
    if (!open) return;
    function handler(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {/* Trigger button */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between gap-2 px-4 py-2.5 bg-white border border-gray-200 rounded-lg text-gray-800 text-sm font-semibold hover:bg-gray-50 transition-colors"
      >
        <span>{current?.label || value}</span>
        <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {/* Dropdown list */}
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-2xl overflow-y-auto max-h-56">
          {sorted.map(s => (
            <button
              key={s.value} type="button"
              onClick={() => { onChange(s.value); setOpen(false); }}
              className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors
                ${s.value === value ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50'}`}
            >
              <span className="w-4 flex-shrink-0">{s.value === value && <Check size={13} />}</span>
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const STATUTS_LIVREUR = ['livre', 'refuse', 'annule', 'pas_rep_lv'];

/* ── Status change modal ── */
function StatusModal({ order, onClose, onSave }) {
  const [newStatus, setNewStatus] = useState(order.status);
  const [note, setNote] = useState('');
  const [reportDate, setReportDate] = useState(order.reportDate || '');

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-5">
          <h3 className="font-bold text-gray-800">Modifier le statut de la commande</h3>
          <button onClick={onClose} aria-label="Fermer" className="p-1 hover:bg-gray-100 rounded"><X size={16} className="text-gray-400" /></button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Nouveau statut</label>
            <StatusPicker value={newStatus} onChange={setNewStatus} />
          </div>

          {newStatus === 'reporter' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Date de rappel</label>
              <input
                type="date"
                value={reportDate}
                onChange={e => setReportDate(e.target.value)}
                className="w-full px-4 py-3 bg-white text-gray-800 rounded-lg text-sm border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Note interne</label>
            <textarea
              value={note} onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none"
              placeholder="Ajouter une note..."
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-5">
          <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50">Annuler</button>
          <button
            onClick={() => { onSave(order.id, newStatus, note, newStatus === 'reporter' ? reportDate : null); onClose(); }}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700"
          >
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Delivery status modal ── */
function ColisBulkActionBar({ selected, setSelected, orders, setOrders, colis, onDeleteOrder, onBulkFacture }) {
  const { statuses } = useStatuses();
  const toast = useToast();
  const [showStatus, setShowStatus] = useState(false);
  const [showLivreur, setShowLivreur] = useState(false);
  const statusRef = useRef(null);
  const livreurRef2 = useRef(null);

  const livreursList = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('livreurs') || '[]').filter(l => l.statut !== false); } catch { return []; }
  }, []);

  useEffect(() => {
    function handler(e) {
      if (statusRef.current && !statusRef.current.contains(e.target)) setShowStatus(false);
      if (livreurRef2.current && !livreurRef2.current.contains(e.target)) setShowLivreur(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const selectedOrders = orders.filter(o => selected.includes(o.id));

  function bulkChangeStatus(newStatus) {
    const ts = now();
    // Même règle que la modification unitaire : un statut hors circuit colis
    // (sauf « reporté » et « annulé ») sort le colis de la Liste des Colis.
    const leavePipeline = !COLIS_PIPELINE.includes(newStatus) && newStatus !== 'reporter' && newStatus !== 'annule';
    setOrders(prev => prev.map(o => {
      if (!selected.includes(o.id)) return o;
      const updated = { ...o, status: newStatus, dateUpdated: ts };
      if (newStatus !== 'reporter') updated.reportDate = null;
      if (leavePipeline) updated.validated = false;
      return updated;
    }));
    setShowStatus(false);
    setSelected([]);
  }

  function bulkAssignLivreur(livreurName) {
    setOrders(prev => prev.map(o => {
      if (!selected.includes(o.id)) return o;
      return { ...o, recipient: { ...o.recipient, delivery: livreurName } };
    }));
    setShowLivreur(false);
    setSelected([]);
  }

  function bulkDelete() {
    if (!selected.length) return;
    if (!window.confirm(`Supprimer définitivement ${selected.length} colis ?`)) return;
    [...selected].forEach(id => onDeleteOrder?.(id));
    setSelected([]);
  }

  function bulkExport() {
    const data = selectedOrders;
    const header = ['ID','Tracking','Nom','Téléphone','Ville','Adresse','Livreur','Produit','Prix','Statut','Date ajout'];
    const csvRows = [header.join(',')];
    // Préfixe ' sur =,+,-,@ : empêche Excel d'exécuter le contenu comme formule.
    const qf = (v) => {
      let t = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
      return `"${t.replace(/"/g, '""')}"`;
    };
    data.forEach(o => {
      const st = statuses.find(s => s.value === o.status);
      csvRows.push([
        qf(o.id), qf(o.trackingNumber || ''), qf(o.recipient?.name || ''), qf(o.recipient?.phone || ''),
        qf(o.recipient?.city || ''), qf(o.recipient?.address || ''),
        qf(o.recipient?.delivery || ''), qf(o.products?.[0]?.name || o.product?.name || ''),
        o.price || 0, qf(st?.label || o.status), qf(o.dateAdded || '')
      ].join(','));
    });
    const blob = new Blob(['﻿' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `colis_selection_${selected.length}_${new Date().toISOString().slice(0,10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }

  function bulkPrintBordereau() {
    const _e = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const data = selectedOrders;
    const rows = data.map(o => `
      <tr>
        <td style="font-weight:bold;color:#1e3a8a">${_e(o.trackingNumber || o.id)}</td>
        <td>${_e(o.recipient?.name || '—')}</td>
        <td>${_e(o.recipient?.phone || '—')}</td>
        <td>${_e(o.recipient?.city || '—')}</td>
        <td>${_e(o.recipient?.address || '—')}</td>
        <td>${_e(o.products?.[0]?.name || o.product?.name || '—')}</td>
        <td style="font-weight:bold">${Number(o.price || 0).toFixed(2)} DH</td>
        <td>${_e(o.recipient?.delivery || '—')}</td>
      </tr>`).join('');
    const totalPrice = data.reduce((s, o) => s + (o.price || 0), 0);
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"/>
    <title>Bordereau - ${data.length} colis</title>
    <style>
      body { font-family: Arial, sans-serif; padding: 24px; font-size: 12px; }
      h1 { font-size: 20px; color: #1e3a8a; margin-bottom: 4px; }
      .meta { color:#555; margin-bottom: 16px; font-size: 11px; }
      table { width:100%; border-collapse:collapse; margin-top:12px; }
      th { background:#1e3a8a; color:#fff; padding:6px 8px; text-align:left; font-size:10px; }
      td { padding:5px 8px; border-bottom:1px solid #e5e7eb; font-size:11px; }
      tr:nth-child(even) td { background:#f8fafc; }
      .total { margin-top:16px; text-align:right; font-size:14px; font-weight:bold; }
      @media print { button { display:none; } body { padding: 12px; } }
    </style></head><body>
    <h1>Bordereau de livraison</h1>
    <div class="meta">Date: <strong>${new Date().toLocaleDateString('fr-MA')}</strong> | Nombre de colis: <strong>${data.length}</strong></div>
    <table>
      <thead><tr><th>Tracking</th><th>Client</th><th>Tél</th><th>Ville</th><th>Adresse</th><th>Produit</th><th>Prix</th><th>Livreur</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="total">Total: ${totalPrice.toFixed(2)} DH</div>
    <script>window.onload=()=>window.print();</script>
    </body></html>`;
    const w = window.open('', '_blank');
    if (!w) { toast.error('Popup bloquée — autorisez les popups pour ce site.'); return; }
    w.document.write(html);
    w.document.close();
  }

  function bulkPrintLabels() {
    const toPrint = colis.filter(o => selected.includes(o.id));
    if (toPrint.length) openLabelPage(toPrint);
  }

  return (
    <div className="bg-gray-900 border-t border-gray-700 px-6 py-3 flex items-center gap-3">
      <div className="flex items-center gap-2 mr-3">
        <span className="bg-blue-600 text-white text-xs font-black px-2.5 py-1 rounded-full">{selected.length}</span>
        <span className="text-sm font-semibold text-white">sélectionnée{selected.length > 1 ? 's' : ''}</span>
      </div>

      <div className="h-6 w-px bg-gray-600 mx-1" />

      {/* Change Status */}
      <div className="relative" ref={statusRef}>
        <button onClick={() => { setShowStatus(o => !o); setShowLivreur(false); }}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors">
          <Check size={13} /> Changer statut <ChevronDown size={11} />
        </button>
        {showStatus && (
          <div className="absolute bottom-full mb-2 left-0 bg-white border border-gray-200 rounded-xl shadow-2xl w-56 max-h-64 overflow-y-auto z-50">
            {DELIVERY_STATUSES.map(s => (
              <button key={s.value} onClick={() => bulkChangeStatus(s.value)}
                className="w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700 border-b border-gray-50 last:border-0 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Assign Livreur */}
      <div className="relative" ref={livreurRef2}>
        <button onClick={() => { setShowLivreur(o => !o); setShowStatus(false); }}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors">
          <Truck size={13} /> Livreur <ChevronDown size={11} />
        </button>
        {showLivreur && (
          <div className="absolute bottom-full mb-2 left-0 bg-white border border-gray-200 rounded-xl shadow-2xl w-56 max-h-64 overflow-y-auto z-50">
            {livreursList.length === 0 && <div className="px-4 py-3 text-xs text-gray-400">Aucun livreur</div>}
            {livreursList.map(l => (
              <button key={l.id} onClick={() => bulkAssignLivreur(l.nom)}
                className="w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700 border-b border-gray-50 last:border-0">
                {l.nom}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Print Bordereau */}
      <button onClick={bulkPrintBordereau}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold transition-colors">
        <Printer size={13} /> Bordereau
      </button>

      {/* Print Labels */}
      <button onClick={bulkPrintLabels}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold transition-colors">
        <Printer size={13} /> Étiquettes
      </button>

      {/* Marquer facturé (commandes livrées) */}
      <button onClick={onBulkFacture}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors">
        <Check size={13} /> Facturer
      </button>

      {/* Export CSV */}
      <button onClick={bulkExport}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs font-semibold transition-colors">
        <Download size={13} /> Exporter
      </button>

      {/* Supprimer */}
      <button onClick={bulkDelete}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-semibold transition-colors">
        <Trash2 size={13} /> Supprimer
      </button>

      <div className="ml-auto">
        <button onClick={() => setSelected([])}
          className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-500 text-gray-300 hover:bg-gray-700 rounded-lg text-xs font-semibold transition-colors">
          <X size={13} /> Annuler
        </button>
      </div>
    </div>
  );
}

/* ── Main page ── */
const isCasa = (city) => {
  if (!city) return false;
  const c = city.toLowerCase().replace(/[\s\-]/g, '');
  return ['casa','casablanca','كازا','كازابلانكا','الدارالبيضاء','الدار البيضاء','dar el beida','darelbeida'].some(k => c.includes(k.replace(/[\s\-]/g, '')));
};

const CLE_VUE = 'victoury_vue_liste_colis';

export default function ListeColisPage({ orders, setOrders, isLoading, onDeleteOrder, fetchDeletedOrders, restoreOrder, purgeOrder }) {
  const { livreurLie } = usePermissions();
  const [tab] = useState('colis');
  /* Vue mémorisée (filtres, page, recherche, défilement) : quand le téléphone
     ferme l'application en arrière-plan (WhatsApp ouvert, mémoire pleine),
     on revient exactement où l'on était au lieu d'une liste remise à zéro. */
  const vue = (() => {
    try {
      const v = JSON.parse(localStorage.getItem(CLE_VUE) || 'null');
      return v && Date.now() - (v.at || 0) < 6 * 3600_000 ? v : {};
    } catch { return {}; }
  })();
  const [search, setSearch] = useState(vue.search || '');
  const debouncedSearch = useDebounce(search, 300);
  const [pgPage, setPgPage] = useState(vue.pgPage || 1);
  const [pgPer, setPgPer] = useState(vue.pgPer || 10);
  const [showArchived, setShowArchived] = useState(!!vue.showArchived);
  const [showTrash, setShowTrash] = useState(false);
  const [trashOrders, setTrashOrders] = useState([]);
  const [trashLoading, setTrashLoading] = useState(false);
  const [restoringId, setRestoringId] = useState(null);
  const [trashSearch, setTrashSearch] = useState('');
  const [restoringAll, setRestoringAll] = useState(false);
  async function openTrash() {
    setShowTrash(true); setTrashSearch('');
    setTrashLoading(true);
    try { setTrashOrders(await fetchDeletedOrders?.() || []); }
    finally { setTrashLoading(false); }
  }
  const trashFiltered = useMemo(() => {
    const q = trashSearch.trim().toLowerCase();
    if (!q) return trashOrders;
    return trashOrders.filter(o =>
      (o.id || '').toLowerCase().includes(q) ||
      (o.trackingNumber || '').toLowerCase().includes(q) ||
      (o.recipient?.name || '').toLowerCase().includes(q) ||
      (o.recipient?.city || '').toLowerCase().includes(q));
  }, [trashOrders, trashSearch]);
  async function handleRestore(id) {
    setRestoringId(id);
    try {
      const ok = await restoreOrder?.(id);
      if (ok) { setTrashOrders(prev => prev.filter(o => o.id !== id)); toast.success('Commande restaurée'); }
      else toast.error('Échec de la restauration');
    } finally { setRestoringId(null); }
  }
  async function handlePurge(id) {
    if (!window.confirm('Supprimer DÉFINITIVEMENT cette commande ? (irréversible)')) return;
    setRestoringId(id);
    try {
      const ok = await purgeOrder?.(id);
      if (ok) { setTrashOrders(prev => prev.filter(o => o.id !== id)); toast.success('Supprimée définitivement'); }
      else toast.error('Échec de la suppression');
    } finally { setRestoringId(null); }
  }
  async function handleRestoreAll() {
    const list = trashFiltered;
    if (!list.length) return;
    if (!window.confirm(`Restaurer ${list.length} commande(s) ?`)) return;
    setRestoringAll(true);
    let done = 0;
    for (const o of list) {
      try { if (await restoreOrder?.(o.id)) { done++; setTrashOrders(prev => prev.filter(x => x.id !== o.id)); } } catch {}
    }
    setRestoringAll(false);
    toast.success(`${done} commande(s) restaurée(s)`);
  }
  const [filterOpen, setFilterOpen] = useState(false);
  const [livreurOpen, setLivreurOpen] = useState(false);
  const livreurRef = useRef(null);
  const [whatsappPopup, setWhatsappPopup] = useState(null);
  // Après ouverture de WhatsApp : on DEMANDE si le message est parti (numéro
  // sans WhatsApp, envoi abandonné…) au lieu de le marquer « Envoyé » d'office.
  // Ancienne question « le message est bien parti ? » retirée : on nettoie
  // celle qui pourrait rester en mémoire sur l'appareil.
  useEffect(() => { try { localStorage.removeItem('victoury_envoi_a_confirmer'); } catch { /* ignore */ } }, []);
  const [sentLivreurInfo, setSentLivreurInfo] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('victoury_sent_livreur') || '[]')); } catch { return new Set(); }
  });
  useEffect(() => {
    cloudGet('victoury_sent_livreur').then(remote => {
      if (Array.isArray(remote) && remote.length) {
        setSentLivreurInfo(prev => {
          const merged = new Set([...prev, ...remote]);
          localStorage.setItem('victoury_sent_livreur', JSON.stringify([...merged]));
          return merged;
        });
      }
    });
  }, []);
  const { statuses } = useStatuses();
  const emptyFilter = { livreur: '', ville: '', produit: '', dateFrom: '', dateTo: '', status: '', recu: '', info: '' };
  const [filterForm, setFilterForm] = useState(() => ({ ...emptyFilter, ...(vue.filtre || {}) }));
  const [appliedFilter, setAppliedFilter] = useState(() => ({ ...emptyFilter, ...(vue.filtre || {}) }));
  const listeRef = useRef(null);
  useEffect(() => {
    try {
      localStorage.setItem(CLE_VUE, JSON.stringify({
        search, pgPage, pgPer, showArchived, filtre: appliedFilter,
        scroll: listeRef.current?.scrollTop || 0, at: Date.now(),
      }));
    } catch { /* quota */ }
  }, [search, pgPage, pgPer, showArchived, appliedFilter]);
  useEffect(() => {
    const el = listeRef.current;
    if (!el) return undefined;
    if (vue.scroll) requestAnimationFrame(() => { el.scrollTop = vue.scroll; });
    let t = null;
    const onScroll = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        try {
          const v = JSON.parse(localStorage.getItem(CLE_VUE) || '{}');
          localStorage.setItem(CLE_VUE, JSON.stringify({ ...v, scroll: el.scrollTop, at: Date.now() }));
        } catch { /* quota */ }
      }, 300);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const isFilterActive = Object.values(appliedFilter).some(v => v !== '');
  function applyFilter() { setAppliedFilter({ ...filterForm }); setFilterOpen(false); }
  function resetFilter() { setFilterForm(emptyFilter); setAppliedFilter(emptyFilter); setLivreurOpen(false); }
  // Réinitialiser : recherche + filtres effacés, tous les colis à nouveau.
  // Même effet qu'un re-clic sur « Liste des Colis » dans la barre latérale.
  function reinitialiserVue() {
    setSearch(''); setFilterForm(emptyFilter); setAppliedFilter(emptyFilter);
    setPgPage(1); setSelected([]); setShowArchived(false); setFilterOpen(false);
    try { localStorage.removeItem(CLE_VUE); } catch { /* ignore */ }
    if (listeRef.current) listeRef.current.scrollTop = 0;
    window.scrollTo({ top: 0 });
  }
  useEffect(() => {
    const onReclick = (e) => {
      if (e.detail?.path && e.detail.path !== '/liste-colis') return;
      reinitialiserVue();
    };
    window.addEventListener('route-reclick', onReclick);
    return () => window.removeEventListener('route-reclick', onReclick);
  }, []);

  /* ── Saved filters ── */
  const [savedFilters, setSavedFilters] = useState(() => {
    try { return JSON.parse(localStorage.getItem('victoury_saved_filters') || '[]'); } catch { return []; }
  });
  const [saveFilterName, setSaveFilterName] = useState('');
  const [savedFilterDropdown, setSavedFilterDropdown] = useState(false);
  const savedFilterRef = useRef(null);
  useEffect(() => {
    cloudGet('victoury_saved_filters').then(remote => {
      if (Array.isArray(remote) && remote.length > 0) setSavedFilters(remote);
    }).catch(() => {});
  }, []);
  function persistSavedFilters(list) { localStorage.setItem('victoury_saved_filters', JSON.stringify(list)); cloudSet('victoury_saved_filters', list); setSavedFilters(list); }
  function handleSaveFilter() {
    const name = saveFilterName.trim();
    if (!name) return;
    const entry = { name, filter: { ...filterForm }, id: Date.now() };
    const list = [...savedFilters.filter(f => f.name !== name), entry];
    persistSavedFilters(list);
    setSaveFilterName('');
  }
  function loadSavedFilter(entry) {
    setFilterForm(entry.filter);
    setAppliedFilter(entry.filter);
    setSavedFilterDropdown(false);
  }
  function deleteSavedFilter(id) {
    persistSavedFilters(savedFilters.filter(f => f.id !== id));
  }
  React.useEffect(() => {
    if (!savedFilterDropdown) return;
    function handler(e) { if (savedFilterRef.current && !savedFilterRef.current.contains(e.target)) setSavedFilterDropdown(false); }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [savedFilterDropdown]);

  function parseFrDate(str) {
    if (!str) return null;
    const m = str.match(/(\d+)\/(\d+)\/(\d+)/);
    return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
  }
  React.useEffect(() => {
    if (!livreurOpen) return;
    function handler(e) { if (livreurRef.current && !livreurRef.current.contains(e.target)) setLivreurOpen(false); }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [livreurOpen]);
  const [editOrder, setEditOrder] = useState(null);
  const [editOrderFull, setEditOrderFull] = useState(null);
  const [deliveryOrder, setDeliveryOrder] = useState(null);
  const [historyOrder, setHistoryOrder] = useState(null);
  const [selected, setSelected] = useState([]);
  const [showScanner, setShowScanner] = useState(false);
  const toast = useToast();

  /* Manual facture toggles stored in localStorage */
  const [manualFacture, setManualFacture] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('victoury_manual_facture') || '[]')); }
    catch { return new Set(); }
  });

  /* Reçu toggles stored in localStorage */
  const [recuIds, setRecuIds] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('victoury_recu_ids') || '[]')); }
    catch { return new Set(); }
  });

  useEffect(() => {
    cloudGet('victoury_recu_ids').then(val => {
      if (Array.isArray(val)) {
        const merged = new Set([...recuIds, ...val]);
        localStorage.setItem('victoury_recu_ids', JSON.stringify([...merged]));
        setRecuIds(merged);
      }
    });
    cloudGet('victoury_manual_facture').then(val => {
      if (Array.isArray(val)) {
        const merged = new Set([...manualFacture, ...val]);
        localStorage.setItem('victoury_manual_facture', JSON.stringify([...merged]));
        setManualFacture(merged);
      }
    });
  }, []);

  function toggleRecu(orderId) {
    const current = orders.find(o => o.id === orderId);
    const removing = estRecu(current, recuIds);
    const next = new Set(recuIds);
    if (removing) { next.delete(orderId); } else { next.add(orderId); }
    setRecuIds(next);
    localStorage.setItem('victoury_recu_ids', JSON.stringify([...next]));
    // fusionner avec le cloud avant d'écrire pour ne pas écraser les scans d'autres appareils
    cloudGet('victoury_recu_ids').then(cloud => {
      const merged = new Set([...(Array.isArray(cloud) ? cloud : []), ...next]);
      if (removing) merged.delete(orderId);
      localStorage.setItem('victoury_recu_ids', JSON.stringify([...merged]));
      cloudSet('victoury_recu_ids', [...merged]);
    }).catch(() => cloudSet('victoury_recu_ids', [...next]));
    // source de vérité : colonne recu de la table orders (synchro realtime)
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, recu: !removing } : o));
    // L'erreur doit être VISIBLE : sinon le badge affiche « reçu » alors que la base
    // n'a pas changé (les autres appareils ne le verront jamais).
    supabase.from('orders').update({ recu: !removing }).eq('id', orderId).then(({ error }) => {
      if (error) toast.error('Statut « reçu » non enregistré : ' + error.message);
    });
  }

  // Ozon sans livreur encore récupéré : on va le chercher ICI (plus besoin
  // d'ouvrir la fenêtre Livraison 🚚 avant), puis WhatsApp s'ouvre avec le
  // message complet. Un seul clic au lieu de trois.
  const [chargementInfo, setChargementInfo] = useState(null);
  async function sendLivreurInfo(order) {
    if (/ozon/i.test(order.recipient?.delivery || '') && !getOzonDp(order).phone) {
      setChargementInfo(order.id);
      const r = await recupererLivreurOzon(order);
      setChargementInfo(null);
      if (!r.ok) { toast.error(r.raison); return; }
      if (!r.phone) toast.info?.('Numéro du livreur non communiqué par Ozon — message envoyé avec le nom seulement');
    }
    const wa = buildWhatsappMessage(order, 'expedier');
    if (wa) setWhatsappPopup({ ...wa, markSent: true });
    else toast.error("Aucune info livreur disponible (ouvrez Livraison 🚚 pour récupérer le livreur Ozon)");
  }

  // La persistance est faite HORS de l'updater (qui doit rester pur) : sinon
  // l'écriture cloud peut partir deux fois et se télescoper avec elle-même.
  function markLivreurSent(orderId) {
    const next = new Set(sentLivreurInfo);
    if (next.has(orderId)) return;
    next.add(orderId);
    localStorage.setItem('victoury_sent_livreur', JSON.stringify([...next]));
    cloudSet('victoury_sent_livreur', [...next]);
    setSentLivreurInfo(next);
  }

  /* Factures du livreur : numéro de facture par commande, et « Versé »
     seulement si la commande y figure comme LIVRÉE (une commande facturée
     « Annulé » puis livrée n'a pas encore été payée par le livreur). */
  const lireFacturesColis = () => {
    try { return facturesParCommande(JSON.parse(localStorage.getItem('victoury_factures') || '[]')); }
    catch { return new Map(); }
  };
  const [facturesColis, setFacturesColis] = useState(lireFacturesColis);
  useEffect(() => { chargerIgnoresRefacture().then(() => setFacturesColis(lireFacturesColis())); }, []);
  useEffect(() => {
    const onStorage = (e) => { if (e.key === 'victoury_factures') setFacturesColis(lireFacturesColis()); };
    window.addEventListener('storage', onStorage);
    const interval = setInterval(() => setFacturesColis(lireFacturesColis()), 5000);
    return () => { window.removeEventListener('storage', onStorage); clearInterval(interval); };
  }, []);
  const paidOrderIds = useMemo(() => {
    const ids = new Set();
    for (const [id, entrees] of facturesColis) {
      if (entrees.some(e => e.statut === 'paye' && ['livre', 'change', 'echange_recu'].includes(e.status))) ids.add(id);
    }
    return ids;
  }, [facturesColis]);

  const facturedIds = useMemo(() => new Set([...manualFacture, ...paidOrderIds]), [manualFacture, paidOrderIds]);

  function toggleFacture(orderId) {
    const next = new Set(manualFacture);
    if (next.has(orderId)) next.delete(orderId); else next.add(orderId);
    localStorage.setItem('victoury_manual_facture', JSON.stringify([...next]));
    cloudSet('victoury_manual_facture', [...next]);
    setManualFacture(next);
  }

  // Marque en bloc « Facturé » les commandes LIVRÉES sélectionnées.
  function bulkFacture() {
    const ids = colis.filter(o => selected.includes(o.id) && o.status === 'livre').map(o => o.id);
    if (!ids.length) { toast.warning('Aucune commande livrée dans la sélection'); return; }
    const next = new Set([...manualFacture, ...ids]);
    localStorage.setItem('victoury_manual_facture', JSON.stringify([...next]));
    cloudSet('victoury_manual_facture', [...next]);
    setManualFacture(next);
    toast.success(`${ids.length} commande(s) marquée(s) facturée(s)`);
    setSelected([]);
  }

  function toggleSelect(id) {
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  }
  function toggleAll() {
    const pageIds = pagedColis.map((o) => o.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
    if (allSelected) {
      setSelected((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelected((prev) => [...new Set([...prev, ...pageIds])]);
    }
  }

  /* Show only orders in the colis pipeline */
  // Archive : commande terminée (livrée / retour ou échange reçu) et âgée de +45 jours
  const ARCHIVE_DAYS = 45;
  const ARCHIVE_STATES = ['livre', 'retour_recu', 'echange_recu'];
  const isArchived = (o) => {
    if (!ARCHIVE_STATES.includes(o.status)) return false;
    // On archive selon la date d'ENTRÉE dans le système (created_at), pas la date de la
    // commande : les données historiques importées récemment ne doivent pas être archivées.
    let d = o.createdAt ? new Date(o.createdAt) : null;
    if (!d || isNaN(d.getTime())) d = parseFrDate(o.dateAdded);
    if (!d) return false;
    return (Date.now() - d.getTime()) > ARCHIVE_DAYS * 86400000;
  };

  /* Bouton « Envoyer info » : visible si le colis est en route, a un téléphone,
     et si l'info du livreur est connue (agent Ozon réel récupéré, ou livreur
     personnel nommé avec téléphone). Même règle pour le filtre « Info livreur ». */
  const infoLivreurDispo = (o) => {
    if (!((o.status === 'expedier' || o.status === 'recu_livreur') && o.recipient?.phone)) return false;
    const delivery = o.recipient?.delivery || '';
    if (/ozon/i.test(delivery)) { const dp = getOzonDp(o); return !!(dp.name || dp.phone); }
    if (!delivery) return false;
    try { return JSON.parse(localStorage.getItem('livreurs') || '[]').some(l => l.nom === delivery && l.telephone); } catch { return false; }
  };

  const enDistributionOzon = (o) => !!o.recipient?.phone && /ozon/i.test(o.recipient?.delivery || '')
    && /distribution/i.test(o.ozoneLastStatus || '');

  const colis = useMemo(() => {
    const q = debouncedSearch.toLowerCase();
    const af = appliedFilter;
    // Dédoublonnage par id : jamais deux lignes pour la même commande.
    const seenIds = new Set();
    const filtered = orders.filter((o) => {
      if (seenIds.has(o.id)) return false;
      seenIds.add(o.id);
      return true;
    }).filter((o) => {
      const inPipeline = COLIS_PIPELINE.includes(o.status) || (!!o.trackingNumber && !!o.validated);
      if (!inPipeline) return false;
      // La recherche traverse tout (actifs + archives). Sans recherche : vue active masque
      // les archivées, vue archives ne montre qu'elles.
      if (!q && (showArchived ? !isArchived(o) : isArchived(o))) return false;
      // Recherche par téléphone : on compare aussi la version normalisée (0 initial rétabli),
      // et on retire tout ce qui n'est pas chiffre dans la requête pour tolérer espaces/tirets.
      const qDigits = q.replace(/\D/g, '');
      const matchSearch = !q ||
        o.id.toLowerCase().includes(q) ||
        (o.recipient?.name || '').toLowerCase().includes(q) ||
        (o.recipient?.city || '').toLowerCase().includes(q) ||
        (o.trackingNumber || '').toLowerCase().includes(q) ||
        (o.recipient?.phone || '').toLowerCase().includes(q) ||
        (qDigits && normalizePhone(o.recipient?.phone).includes(qDigits));
      if (!matchSearch) return false;
      if (af.status && o.status !== af.status) return false;
      /* « Reçu » se lit sur la commande OU sur la liste locale héritée : filtrer
         sur la seule colonne laisserait de côté les colis cochés avant qu'elle
         existe. */
      if (af.recu) {
        const recu = estRecu(o, recuIds);
        if (af.recu === 'oui' ? !recu : recu) return false;
      }
      // Info livreur : « à envoyer » = bouton bleu 📩, « envoyé » = ✓ Envoyé.
      if (af.info === 'envoye' && !sentLivreurInfo.has(o.id)) return false;
      // « À envoyer » : info du livreur connue, OU colis Ozon « Mise en distribution »
      // (le livreur est sorti avec : on récupère son numéro via 🚚 puis on l'envoie).
      if (af.info === 'a_envoyer' && (sentLivreurInfo.has(o.id) || !(infoLivreurDispo(o) || enDistributionOzon(o)))) return false;
      if (af.livreur && !(o.recipient?.delivery || '').toLowerCase().includes(af.livreur.toLowerCase())) return false;
      if (af.ville && !(o.recipient?.city || '').toLowerCase().includes(af.ville.toLowerCase())) return false;
      if (af.produit) {
        const prods = o.products?.length ? o.products : [o.product];
        if (!prods.some(p => p?.name?.toLowerCase().includes(af.produit.toLowerCase()))) return false;
      }
      if (af.dateFrom || af.dateTo) {
        const d = parseFrDate(o.dateAdded);
        if (!d) return false;
        if (af.dateFrom && d < new Date(af.dateFrom + 'T00:00:00')) return false;
        if (af.dateTo && d > new Date(af.dateTo + 'T23:59:59')) return false;
      }
      return true;
    });
    // Les plus récemment ajoutées / mises à jour en premier : une commande qui vient
    // d'être validée depuis « Confirmé » ou dont le statut change remonte en haut.
    // On parse date + HEURE (fr-MA « jj/mm/aaaa hh:mm:ss » ou ISO « aaaa-mm-jj hh:mm »).
    const parseTs = (s) => {
      s = s || '';
      let m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
      if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
      m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
      if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
      const d = Date.parse(s);
      return isNaN(d) ? 0 : d;
    };
    // Tri stable : chaque commande garde sa place. Seule une commande réellement
    // mise à jour (nouvelle date de mise à jour) remonte. Départage déterministe
    // par date d'ajout puis par id, pour que des dates identiques (ex. un lot
    // horodaté d'un coup) ne fassent pas « sauter » les lignes à chaque synchro.
    const cmp = (a, b) => {
      const d = parseTs(b.dateUpdated || b.dateAdded) - parseTs(a.dateUpdated || a.dateAdded);
      if (d) return d;
      const da = parseTs(b.dateAdded) - parseTs(a.dateAdded);
      if (da) return da;
      return String(b.id).localeCompare(String(a.id));
    };
    return filtered.sort(cmp);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, debouncedSearch, appliedFilter, showArchived, recuIds, sentLivreurInfo]);

  const archivedCount = useMemo(() => orders.reduce((n, o) => {
    const inPipeline = COLIS_PIPELINE.includes(o.status) || (!!o.trackingNumber && !!o.validated);
    return n + (inPipeline && isArchived(o) ? 1 : 0);
  }, 0), [orders]);

  const maxPage = Math.max(1, Math.ceil(colis.length / pgPer));
  useEffect(() => {
    if (pgPage > maxPage && colis.length > 0) setPgPage(maxPage);
  }, [pgPage, maxPage, colis.length]);
  const pagedColis = useMemo(() => paginate(colis, Math.min(pgPage, maxPage), pgPer), [colis, pgPage, maxPage, pgPer]);

  /* Motif Ozon des colis refusés / annulés affichés (« Annulé par : Client »…),
     demandé en arrière-plan, deux à la fois, et gardé en cache 6 h. */
  const [etapesOz, setEtapesOz] = useState(lireEtapesCache);
  const motifsACharger = pagedColis
    .filter(o => /refus|annul/i.test(o.ozoneLastStatus || '') && /ozon/i.test(o.recipient?.delivery || '')
      && !(etapesOz[o.id] && Date.now() - etapesOz[o.id].at < 6 * 3600e3))
    .map(o => o.id).join(',');
  useEffect(() => {
    if (!motifsACharger) return;
    const file = pagedColis.filter(o => motifsACharger.split(',').includes(o.id));
    let annule = false;
    const ouvrier = async () => {
      while (!annule && file.length) {
        const o = file.shift();
        const e = (await chargerEtapeOzon(o).catch(() => null)) || { statut: '', commentaire: '', date: '', motif: '' };
        const saved = ecrireEtapeCache(o.id, e);
        if (!annule) setEtapesOz(prev => ({ ...prev, [o.id]: saved }));
      }
    };
    Promise.all([ouvrier(), ouvrier()]);
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motifsACharger]);

  function handleStatusSave(orderId, newStatus, note, reportDate) {
    const ts = now();
    const order = orders.find(o => o.id === orderId);
    // « Reporté » depuis la Liste des Colis : le colis reste un colis (on garde
    // validated/trackingNumber) pour qu'il demeure dans la Liste des Colis et ne
    // saute pas dans l'onglet Reporté des commandes.
    const leavePipeline = !COLIS_PIPELINE.includes(newStatus) && newStatus !== 'reporter' && newStatus !== 'annule';
    setOrders((prev) => prev.map((o) => {
      if (o.id !== orderId) return o;
      const prevNote = o.note || '';
      const addedNote = note ? `\nNote interne: ${note}` : '';
      const updated = { ...o, status: newStatus, dateUpdated: ts, note: prevNote + addedNote, reportDate: newStatus === 'reporter' ? (reportDate || o.reportDate) : null };
      // On sort le colis du circuit, mais on GARDE son code de suivi : l'effacer
      // ferait perdre définitivement le numéro déjà communiqué au transporteur.
      if (leavePipeline) updated.validated = false;
      return updated;
    }));
    if (order && order.recipient?.phone) {
      const wa = buildWhatsappMessage(order, newStatus);
      if (wa) setWhatsappPopup({ ...wa });
    }
  }

  function saveOrderFull(updated) {
    // Horodater la modification est INDISPENSABLE : la date sert d'arbitre lors
    // des re-synchronisations (Realtime, rattrapage, file hors ligne). Sans elle,
    // la commande garde une date ancienne et un instantané périmé venu d'un autre
    // appareil est jugé « plus récent » — il écrase alors la correction (c'est
    // ainsi qu'un code de suivi rectifié à la main pouvait revenir en arrière).
    setOrders(prev => prev.map(o => o.id === updated.id ? { ...updated, dateUpdated: now() } : o));
    setEditOrderFull(null);
  }

  function deactivateOrder(orderId) {
    const ts = now();
    setOrders(prev => prev.map(o => o.id === orderId
      // Désactivation : le code de suivi est CONSERVÉ (il reste connu du transporteur).
      ? { ...o, status: 'confirme', dateUpdated: ts, validated: false }
      : o
    ));
  }

  /* L'interrupteur ne savait que désactiver : le rallumer ne faisait rien, sans
   * message ni retour visuel. Une commande dévalidée — ou saisie à la main après
   * coup — restait donc hors de toute facture, définitivement.
   *
   * Le statut n'est pas touché : il est le résultat constaté, pas une étape à
   * refaire. Une commande livrée redevient simplement facturable. */
  function activateOrder(orderId) {
    const ts = now();
    setOrders(prev => prev.map(o => (o.id === orderId ? { ...o, dateUpdated: ts, validated: true } : o)));
  }

  if (isLoading) return (
    <div className="flex flex-col h-full p-4 gap-3 animate-pulse">
      <div className="h-9 w-48 bg-gray-200 rounded-lg" />
      <div className="h-10 w-full bg-gray-200 rounded-xl" />
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="h-14 w-full bg-gray-200 rounded-xl" />
      ))}
    </div>
  );


  function exportColisCSV(data) {
    const header = ['ID','Tracking','Nom','Téléphone','Ville','Adresse','Livreur','Produit','Prix','Statut','Date ajout'];
    const csvRows = [header.join(',')];
    const qf = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    data.forEach(o => {
      const st = statuses.find(s => s.value === o.status);
      csvRows.push([
        qf(o.id), qf(o.trackingNumber || ''), qf(o.recipient?.name || ''), qf(o.recipient?.phone || ''),
        qf(o.recipient?.city || ''), qf(o.recipient?.address || ''),
        qf(o.recipient?.delivery || ''), qf(o.products?.[0]?.name || o.product?.name || ''),
        o.price || 0, qf(st?.label || o.status), qf(o.dateAdded || '')
      ].join(','));
    });
    const blob = new Blob(['﻿' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `colis_${new Date().toISOString().slice(0,10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header with tabs */}
      <div className="bg-white border-b border-gray-200 px-4 sm:px-6 py-2 sm:py-3 pl-16 sm:pl-6 flex items-center flex-wrap gap-x-2 sm:gap-x-3 gap-y-1.5 sm:gap-y-2">
        <span className="font-bold text-gray-700 text-sm sm:text-base whitespace-nowrap">{showArchived ? 'Archives' : 'Liste des colis'}</span>
        <span className="text-[11px] sm:text-xs bg-blue-100 text-blue-700 px-1.5 sm:px-2 py-0.5 rounded-full font-semibold">{colis.length}</span>
        {(showArchived || archivedCount > 0) && (
          <button
            onClick={() => { setShowArchived(v => !v); setPgPage(1); }}
            className={`flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md sm:rounded-lg border transition whitespace-nowrap ${showArchived ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}
            title={showArchived ? 'Retour aux colis actifs' : `Archives (${archivedCount}) — commandes livrées de plus de 45 jours`}
          >
            📦{showArchived && <span>Retour</span>}
          </button>
        )}
        {/* Recherche en pleine largeur sur mobile : partagée avec les six boutons
            d'action, elle se réduisait à trois caractères — impossible d'y relire
            un numéro de téléphone qu'on vient de saisir. */}
        {tab === 'colis' && (
          <div className="relative flex items-center basis-full sm:basis-auto sm:flex-1 sm:max-w-[13rem]">
            <input
              value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une commande..."
              className="w-full min-w-0 h-9 pl-3 pr-3 border border-r-0 border-blue-500 rounded-l-md text-sm bg-white focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-200"
            />
            <button className="h-9 px-3 shrink-0 border border-blue-500 bg-blue-600 text-white rounded-r-md hover:bg-blue-700 transition">
              <Search size={16} />
            </button>
          </div>
        )}
        {tab === 'colis' && (<>
          <button
            onClick={() => setFilterOpen(o => !o)}
            className={`ml-auto p-2 rounded-md border text-sm transition-colors ${
              isFilterActive ? 'border-indigo-400 bg-indigo-50 text-indigo-600'
              : filterOpen ? 'border-gray-400 bg-gray-100 text-gray-700'
              : 'border-gray-200 text-gray-500 hover:bg-gray-50'
            }`}
            title="Filtre avancé"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
          </button>
          {(search || isFilterActive || showArchived) && (
            <button onClick={reinitialiserVue} title="Réinitialiser : effacer la recherche et les filtres"
              className="flex items-center gap-1 px-2.5 py-2 rounded-md border border-red-200 bg-red-50 text-red-600 text-xs font-semibold hover:bg-red-100 transition-colors">
              <RotateCcw size={14} /> Réinitialiser
            </button>
          )}
          <button onClick={() => exportColisCSV(colis)} className="p-2 rounded-lg border border-emerald-100 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors" title="Exporter CSV">
            <Download size={14} />
          </button>
          <button onClick={() => {
            const toPrint = selected.length > 0 ? colis.filter(o => selected.includes(o.id)) : colis;
            if (toPrint.length === 0) return;
            openLabelPage(toPrint);
          }} className="p-2 rounded-lg border border-rose-100 bg-rose-50 text-rose-500 hover:bg-rose-100 transition-colors" title="Imprimer étiquettes">
            <Printer size={14} />
          </button>
        </>)}
      </div>


      {/* Advanced Filter Panel */}
      {filterOpen && tab === 'colis' && (() => {
        const livreursList = (() => { try { return JSON.parse(localStorage.getItem('livreurs') || '[]'); } catch { return []; } })();
        const livFiltered = livreursList.filter(l => l.statut !== false && (!filterForm.livreur || l.nom.toLowerCase().includes(filterForm.livreur.toLowerCase())));
        return (
          <div className="border-b border-gray-200 shadow-sm">
            {/* Dark header */}
            <div className="bg-gray-800 px-6 py-2.5 flex items-center justify-between">
              <span className="font-bold text-white text-sm tracking-wide">Filtre avancé</span>
              <button onClick={() => setFilterOpen(false)} className="text-gray-400 hover:text-white transition"><X size={14} /></button>
            </div>
            {/* Filter body */}
            <div className="bg-white px-6 py-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {/* État */}
                <div>
                  <label className="block text-xs text-gray-500 font-semibold mb-1">État</label>
                  <select
                    value={filterForm.status || ''}
                    onChange={e => setFilterForm(p => ({ ...p, status: e.target.value }))}
                    className="w-full bg-white border border-gray-300 rounded px-3 py-1.5 text-sm text-gray-800 focus:outline-none focus:border-blue-400"
                  >
                    <option value="">Tous les états</option>
                    {statuses.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
                {/* Reçu — pour séparer ce qui est rentré au dépôt de ce qui est
                    encore dehors, la seule question qui compte au retour. */}
                <div>
                  <label className="block text-xs text-gray-500 font-semibold mb-1">Reçu</label>
                  <select
                    value={filterForm.recu || ''}
                    onChange={e => setFilterForm(p => ({ ...p, recu: e.target.value }))}
                    className="w-full bg-white border border-gray-300 rounded px-3 py-1.5 text-sm text-gray-800 focus:outline-none focus:border-blue-400"
                  >
                    <option value="">Tous</option>
                    <option value="oui">Reçu</option>
                    <option value="non">Non reçu</option>
                  </select>
                </div>
                {/* Info livreur envoyée au client (bouton 📩 Envoyer info / ✓ Envoyé). */}
                <div>
                  <label className="block text-xs text-gray-500 font-semibold mb-1">Info livreur</label>
                  <select
                    value={filterForm.info || ''}
                    onChange={e => setFilterForm(p => ({ ...p, info: e.target.value }))}
                    className="w-full bg-white border border-gray-300 rounded px-3 py-1.5 text-sm text-gray-800 focus:outline-none focus:border-blue-400"
                  >
                    <option value="">Tous</option>
                    <option value="a_envoyer">📩 À envoyer</option>
                    <option value="envoye">✓ Envoyé</option>
                  </select>
                </div>
                {/* Livreurs — autocomplete */}
                <div ref={livreurRef} className="relative">
                  <label className="block text-xs text-gray-500 font-semibold mb-1">Livreurs</label>
                  <div className="relative">
                    <input
                      value={filterForm.livreur}
                      onChange={e => { setFilterForm(p => ({ ...p, livreur: e.target.value })); setLivreurOpen(true); }}
                      onFocus={() => setLivreurOpen(true)}
                      placeholder="Rechercher un..."
                      className="w-full bg-white border border-gray-300 rounded px-3 py-1.5 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:border-blue-400 pr-8"
                    />
                    <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-blue-500" />
                  </div>
                  {livreurOpen && livFiltered.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded shadow-lg max-h-44 overflow-y-auto">
                      {filterForm.livreur && (
                        <div className="px-3 py-2 text-xs text-gray-400 cursor-pointer hover:bg-gray-50" onMouseDown={() => { setFilterForm(p => ({ ...p, livreur: '' })); setLivreurOpen(false); }}>— Tous les livreurs</div>
                      )}
                      {livFiltered.map(l => (
                        <div key={l.id}
                          onMouseDown={() => { setFilterForm(p => ({ ...p, livreur: l.nom })); setLivreurOpen(false); }}
                          className="px-3 py-2 text-sm text-gray-800 cursor-pointer hover:bg-gray-50 border-b border-gray-50 last:border-0">
                          {l.nom} {l.telephone ? <span className="text-gray-400">({l.telephone})</span> : <span className="text-gray-400">()</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {/* Villes */}
                <div>
                  <label className="block text-xs text-gray-500 font-semibold mb-1">Villes</label>
                  <div className="relative">
                    <input value={filterForm.ville} onChange={e => setFilterForm(p => ({ ...p, ville: e.target.value }))} placeholder="Rechercher une..." className="w-full bg-white border border-gray-300 rounded px-3 py-1.5 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:border-blue-400 pr-8" />
                    <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-blue-500" />
                  </div>
                </div>
                {/* Produits */}
                <div>
                  <label className="block text-xs text-gray-500 font-semibold mb-1">Produits</label>
                  <div className="relative">
                    <input value={filterForm.produit} onChange={e => setFilterForm(p => ({ ...p, produit: e.target.value }))} placeholder="Rechercher un..." className="w-full bg-white border border-gray-300 rounded px-3 py-1.5 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:border-blue-400 pr-8" />
                    <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-blue-500" />
                  </div>
                </div>
              </div>
              {/* Raccourcis de période */}
              <div className="flex flex-wrap items-center gap-1.5 mt-3">
                <span className="text-xs text-gray-500 font-semibold mr-1">Période :</span>
                {[
                  { label: "Aujourd'hui", days: 0 },
                  { label: '7 jours', days: 6 },
                  { label: '30 jours', days: 29 },
                  { label: 'Ce mois', month: true },
                ].map(preset => (
                  <button key={preset.label}
                    onClick={() => {
                      const to = new Date();
                      const from = preset.month
                        ? new Date(to.getFullYear(), to.getMonth(), 1)
                        : new Date(to.getTime() - preset.days * 86400000);
                      // format LOCAL : toISOString() recule d'un jour en UTC+1
                      const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                      setFilterForm(p => ({ ...p, dateFrom: iso(from), dateTo: iso(to) }));
                    }}
                    className="px-2.5 py-1 rounded-full border border-gray-300 text-xs text-gray-700 hover:bg-blue-50 hover:border-blue-300 transition">
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-3">
                {/* Du (date d'ajout) */}
                <div>
                  <label className="block text-xs text-gray-500 font-semibold mb-1">Du</label>
                  <input type="date" value={filterForm.dateFrom} onChange={e => setFilterForm(p => ({ ...p, dateFrom: e.target.value }))} className="w-full bg-white border border-gray-300 rounded px-2 py-1.5 text-xs text-gray-800 focus:outline-none focus:border-blue-400" />
                </div>
                {/* Au (date d'ajout) */}
                <div>
                  <label className="block text-xs text-gray-500 font-semibold mb-1">Au</label>
                  <input type="date" value={filterForm.dateTo} onChange={e => setFilterForm(p => ({ ...p, dateTo: e.target.value }))} className="w-full bg-white border border-gray-300 rounded px-2 py-1.5 text-xs text-gray-800 focus:outline-none focus:border-blue-400" />
                </div>
                {/* Buttons */}
                <div className="col-span-2 flex items-end justify-end gap-2">
                  <button onClick={resetFilter} className="px-4 py-1.5 rounded bg-teal-500 hover:bg-teal-600 text-sm text-white font-semibold transition-colors">Réinitialiser</button>
                  <button onClick={applyFilter} className="px-4 py-1.5 rounded bg-gray-700 hover:bg-gray-800 text-sm text-white font-semibold transition-colors">Appliquer les filtres</button>
                </div>
              </div>
              {/* Saved filters row */}
              <div className="flex items-center gap-2 mt-3 pt-3 border-t border-gray-100">
                <div className="flex items-center gap-1.5 flex-1">
                  <input
                    value={saveFilterName}
                    onChange={e => setSaveFilterName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleSaveFilter(); }}
                    placeholder="Nom du filtre..."
                    className="border border-gray-300 rounded px-2.5 py-1.5 text-xs text-gray-800 focus:outline-none focus:border-blue-400 w-40"
                  />
                  <button
                    onClick={handleSaveFilter}
                    disabled={!saveFilterName.trim()}
                    className="flex items-center gap-1 px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-700 text-xs text-white font-semibold transition-colors disabled:opacity-40"
                  >
                    <BookmarkPlus size={12} /> Sauvegarder
                  </button>
                </div>
                {savedFilters.length > 0 && (
                  <div ref={savedFilterRef} className="relative">
                    <button
                      onClick={() => setSavedFilterDropdown(o => !o)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded border border-indigo-300 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 transition-colors"
                    >
                      <Bookmark size={12} /> Filtres sauvegardés ({savedFilters.length}) <ChevronDown size={10} />
                    </button>
                    {savedFilterDropdown && (
                      <div className="absolute right-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-lg min-w-[200px] max-h-48 overflow-y-auto">
                        {savedFilters.map(sf => (
                          <div key={sf.id} className="flex items-center justify-between px-3 py-2 hover:bg-gray-50 border-b border-gray-50 last:border-0">
                            <button
                              onMouseDown={() => loadSavedFilter(sf)}
                              className="text-sm text-gray-800 font-medium text-left flex-1 truncate"
                            >
                              {sf.name}
                            </button>
                            <button
                              onMouseDown={() => deleteSavedFilter(sf.id)}
                              className="p-1 text-gray-400 hover:text-red-500 transition-colors ml-2 shrink-0"
                            >
                              <X size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Table */}
      <div ref={listeRef} className="flex-1 overflow-auto px-4 pb-4">
      <div className="border border-gray-200 rounded-xl overflow-x-auto shadow-sm">
        <table className="w-full text-sm table-fixed border-collapse min-w-[1180px]">
          <colgroup>
            <col style={{ width: '44px' }} /><col style={{ width: '210px' }} /><col style={{ width: '210px' }} />
            <col style={{ width: '90px' }} /><col style={{ width: '140px' }} /><col style={{ width: '180px' }} />
            <col style={{ width: '120px' }} /><col style={{ width: '130px' }} /><col style={{ width: '70px' }} /><col style={{ width: '96px' }} />
          </colgroup>
          <thead className="bg-gray-50 border-b border-gray-200 sticky top-0 z-10">
            <tr>
                <th className="px-4 py-3">
                <input type="checkbox" checked={pagedColis.length > 0 && pagedColis.every((o) => selected.includes(o.id))} onChange={toggleAll} className="w-4 h-4 rounded" />
              </th>
            {['Destinataire', 'Produits', 'Prix', 'État', 'Note', 'LIV', 'Date', 'Validé', 'Action'].map((h) => (
                <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>
              ))}
            </tr>
          </thead>
        </table>
        <div className="block">
        <table className="w-full text-sm table-fixed border-separate border-spacing-y-1 min-w-[1180px] [&_tbody_td]:align-middle">
          <colgroup>
            <col style={{ width: '44px' }} /><col style={{ width: '210px' }} /><col style={{ width: '210px' }} />
            <col style={{ width: '90px' }} /><col style={{ width: '140px' }} /><col style={{ width: '180px' }} />
            <col style={{ width: '120px' }} /><col style={{ width: '130px' }} /><col style={{ width: '70px' }} /><col style={{ width: '96px' }} />
          </colgroup>
          <tbody>
            {colis.length === 0 ? (
              <tr><td colSpan={10} className="py-16 text-center text-gray-400 text-sm">
                <div className="flex flex-col items-center gap-2">
                  <svg className="w-10 h-10 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
                  <span>Aucun colis dans le pipeline</span>
                </div>
              </td></tr>
            ) : pagedColis.map((o, idx) => {
              const delivery = o.recipient?.delivery || '—';
              return (
                <tr key={o.id} className={`border rounded-xl transition-all ${selected.includes(o.id) ? 'bg-indigo-50 border-indigo-300 shadow-sm' : isCasa(o.recipient?.city) ? 'bg-sky-50/70 border-sky-300 hover:bg-sky-100/60' : 'bg-white border-gray-200 hover:border-blue-300 hover:shadow-sm'}`}>
                  {/* Checkbox */}
                  <td className="px-4 py-3 w-8">
                    <input type="checkbox" checked={selected.includes(o.id)} onChange={() => toggleSelect(o.id)} className="w-4 h-4 rounded" />
                  </td>
                  {/* Destinataire */}
                  <td className="px-4 py-3 min-w-[220px]">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-sm font-bold text-orange-600 font-mono">{o.trackingNumber || o.id}</span>
                      {o.trackingNumber && (
                        <button
                          onClick={() => navigator.clipboard.writeText(o.trackingNumber).then(() => toast.success('Copié !')).catch(() => {})}
                          className="p-0.5 rounded text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                          title="Copier le numéro de suivi"
                        >
                          <Copy size={11} />
                        </button>
                      )}
                    </div>
                    <div className="text-base font-bold text-gray-900 break-words">{o.recipient.name}</div>
                    <div className="text-sm text-gray-500 mt-0.5 break-words">{o.recipient.address}</div>
                    <div className="text-sm font-bold text-gray-800">{o.recipient.city}</div>
                    <PhoneChip phone={o.recipient?.phone} whatsapp={telephoneWhatsApp(o)} allOrders={orders} />
                    {/* Espace livreur : message prêt pour fixer la livraison avec la cliente. */}
                    {livreurLie && (o.recipient?.whatsapp || o.recipient?.phone) && (
                      <div className="mt-2 grid grid-cols-2 gap-2 max-w-xs">
                        {o.recipient?.phone && (
                          <a href={`tel:${o.recipient.phone}`}
                            className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold">
                            <Phone size={15} /> Appeler
                          </a>
                        )}
                        <a href={`https://wa.me/${numeroWaMe(telephoneWhatsApp(o))}?text=${encodeURIComponent(messageLivreur(o))}`}
                          target="_blank" rel="noreferrer"
                          className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#25D366] text-white text-sm font-semibold">
                          <MessageCircle size={15} /> WhatsApp
                        </a>
                      </div>
                    )}
                    {/* Le camion identifie une livraison OZON. Un livreur PERSONNEL
                        (ex. Mohamed Afkyr) n'a rien à voir avec Ozon : icône personne. */}
                    {delivery !== '—' && (
                      <div className="mt-1.5 flex items-center gap-1 text-xs font-medium text-gray-500">
                        {/ozon/i.test(delivery) ? <Truck size={11} /> : <User size={11} />}
                        <LivreurTag name={delivery} variant="inline" />
                      </div>
                    )}
                    {o.trackingNumber && (
                      <div className="mt-0.5 flex items-center gap-1 text-xs text-green-600 font-mono font-semibold">
                        {/ozon/i.test(delivery) && <Truck size={10} />}
                        <span>{o.trackingNumber}</span>
                      </div>
                    )}
                  </td>

                  {/* Produits */}
                  <td className="px-4 py-3 min-w-[200px] max-w-[280px]">
                    {(o.products?.length > 0 ? o.products : [o.product]).map((p, i) => p && (
                      <div key={i} className="text-sm leading-snug mb-1 break-words">
                        <span className="font-semibold" style={{ color: couleurProduit(p.name) }}>{p.name}</span>
                        {p.size && <span className="ml-1 text-xs text-gray-500 whitespace-nowrap">/ {p.size}</span>}
                        <span className="ml-1 text-xs text-gray-400 whitespace-nowrap">×{p.qty || 1}</span>
                      </div>
                    ))}
                  </td>

                  {/* Prix */}
                  <td className="px-4 py-3 font-bold text-gray-800 whitespace-nowrap">
                    {Number(o.price || 0).toFixed(2)} DH
                  </td>

                  {/* État — click to change */}
                  <td className="px-4 py-3 w-[170px] min-w-[170px] max-w-[170px] align-top">
                    <div className="flex flex-col items-start gap-1">
                    <button
                      onClick={() => setEditOrder(o)}
                      className="flex items-center gap-1 group"
                      title="Cliquer pour modifier le statut"
                    >
                      <Badge statusKey={o.status} />
                      <ChevronDown size={10} className="text-gray-400 group-hover:text-gray-600" />
                    </button>

                    {/* Bouton « Envoyer info » : n'apparaît QUE si l'info du livreur est
                        disponible (à envoyer au client) — soit l'info Ozon locale, soit un
                        livreur nommé (recipient.delivery) trouvé dans la liste `livreurs`.
                        Une fois envoyé → « ✓ Envoyé » (état synchronisé, visible partout). */}
                    {(o.status === 'expedier' || o.status === 'recu_livreur' || enDistributionOzon(o)) && o.recipient?.phone && (() => {
                      const sent = sentLivreurInfo.has(o.id);
                      // Info disponible si :
                      //  - livreur Ozon RÉEL déjà récupéré (via le bouton Livraison 🚚 qui
                      //    interroge Ozon et stocke ozone_dp_) — on n'utilise jamais le
                      //    numéro Ozon générique, seulement l'agent réel ; OU
                      //  - livreur PERSONNEL nommé (liste `livreurs`) avec téléphone.
                      let hasInfo = false;
                      const delivery = o.recipient?.delivery || '';
                      if (/ozon/i.test(delivery)) {
                        // Ozon : le livreur réel est récupéré au clic si besoin
                        // (sendLivreurInfo) — le bouton est donc toujours proposé.
                        hasInfo = true;
                      } else if (delivery) {
                        // Livreur personnel : on prend SES coordonnées, jamais celles d'Ozon.
                        try {
                          const lvs = JSON.parse(localStorage.getItem('livreurs') || '[]');
                          if (lvs.some(l => l.nom === delivery && l.telephone)) hasInfo = true;
                        } catch {}
                      }
                      if (!sent && !hasInfo) return null;
                      return (
                        <button
                          // Toujours cliquable : permet de RENVOYER l'info (ex. corriger un
                          // envoi ou renvoyer après avoir récupéré le vrai livreur Ozon).
                          onClick={() => sendLivreurInfo(o)}
                          disabled={chargementInfo === o.id}
                          title={sent ? 'Renvoyer l\'info livreur' : undefined}
                          className={`text-[10px] px-1.5 py-0.5 rounded-full border font-semibold transition-colors ${
                            sent
                              ? 'bg-green-100 text-green-700 border-green-300 hover:bg-green-200'
                              : 'bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100'
                          }`}
                        >
                          {chargementInfo === o.id ? '⏳ Ozon…' : sent ? '✓ Envoyé' : '📩 Envoyer info'}
                        </button>
                      );
                    })()}

                    {/* Sous-statut Facturé : si la facture est VERSÉE, le colis est verrouillé
                        « Facturé » (non modifiable) + badge « Versé » dessous. Sinon menu déroulant. */}
                    {/* Facture(s) où figure la commande, comme le BL d'Ozon. */}
                    {facturesColis.has(o.id) && (
                      <span className="text-[10px] font-mono text-gray-500 leading-tight">
                        {facturesColis.get(o.id).map(e => e.ref).filter(Boolean).join(' · ')}
                      </span>
                    )}
                    {aRefacturer(o, facturesColis.get(o.id)) && (
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 rounded-md px-1.5 py-0.5 leading-snug max-w-[150px]"
                        title="Facturée quand elle n'était pas livrée : son argent n'est pas encore compté. Ajoutez-la à une nouvelle facture.">
                        ↻ Facturée comme {facturesColis.get(o.id).map(e => STATUS_LABELS_COURTS[e.status] || e.status).join('/')} — à refacturer
                        <button type="button" onClick={(e) => {
                          e.stopPropagation();
                          if (!confirm(`Ne pas refacturer ${o.id} ? (déjà réglée autrement, ou statut erroné)`)) return;
                          ignorerRefacture(o.id); setFacturesColis(new Map(facturesColis));
                        }} className="block mt-1 text-[10px] font-semibold text-gray-600 underline">Ignorer</button>
                      </span>
                    )}
                    {o.status === 'livre' && (
                      paidOrderIds.has(o.id) ? (
                        <div className="flex flex-col items-start gap-1">
                          <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200">
                            <Check size={12} /> Facturé
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-bold text-white bg-green-600">
                            <span className="w-1.5 h-1.5 rounded-full bg-white/90" /> Versé
                          </span>
                        </div>
                      ) : (
                        <SubStatusDropdown
                          active={facturedIds.has(o.id)}
                          onChange={() => toggleFacture(o.id)}
                          activeText="Facturé"
                          inactiveText="Pas facturé"
                          activeClass="bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                          inactiveClass="bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100"
                        />
                      )
                    )}
                    {/* Sous-statut Reçu / Non-reçu — menu déroulant */}
                    {/* Échange : l'ancien article revient aussi au local, à pointer pareil. */}
                    {estRetourPartiel(o) && (
                      <span className="text-[10px] font-bold text-orange-800 bg-orange-100 border border-orange-300 rounded-md px-1.5 py-0.5 leading-snug max-w-[160px]">
                        ↩ Retour : {articlesEnRetour(o).map(p => `${p.name}${p.size ? ` ${p.size}` : ''}`).join(', ')}
                      </span>
                    )}
                    {(o.status === 'refuse' || o.status === 'annule' || o.status === 'retour_recu' || estEchange(o) || estRetourPartiel(o)) && (
                      <SubStatusDropdown
                        active={estRecu(o, recuIds)}
                        onChange={() => toggleRecu(o.id)}
                        activeText="Reçu"
                        inactiveText="Non-reçu"
                        activeClass="bg-green-50 text-green-700 border-green-200 hover:bg-green-100"
                        inactiveClass="bg-red-50 text-red-700 border-red-200 hover:bg-red-100"
                      />
                    )}
                    </div>
                  </td>

                  {/* Note */}
                  <td className="px-4 py-3 w-[230px] min-w-[230px] max-w-[230px] align-top break-words">
                    <div className="flex flex-col gap-2">
                      <NoteCommande note={o.note} noteLivraison={o.noteLivraison} />
                    </div>
                  </td>

                  {/* LIV */}
                  <td className="px-4 py-3">
                    {delivery !== '—' ? (
                      <div className="flex flex-col gap-1 items-start">
                        <LivreurTag name={delivery} />
                        {/* Le statut Ozon n'a de sens que pour une livraison Ozon. */}
                        {o.ozoneLastStatus && /ozon/i.test(delivery) && (() => {
                          const ls = (o.ozoneLastStatus || '').toLowerCase();
                          const ozColor = ls.includes('livr') ? 'bg-green-100 text-green-700'
                            : ls.includes('refus') ? 'bg-red-100 text-red-700'
                            : ls.includes('ramassage') || ls.includes('attente') ? 'bg-amber-100 text-amber-700'
                            : ls.includes('expédi') || ls.includes('recu') || ls.includes('reçu') ? 'bg-blue-100 text-blue-700'
                            : ls.includes('retour') ? 'bg-gray-200 text-gray-700'
                            : 'bg-teal-100 text-teal-700';
                          const motif = /refus|annul/i.test(ls) ? etapesOz[o.id]?.motif : '';
                          return (
                            <>
                              <span className={`text-sm font-bold px-2.5 py-1 rounded-md ${ozColor}`}>{o.ozoneLastStatus}</span>
                              {motif && (
                                <span className="max-w-[220px] text-[11px] font-semibold text-red-700 bg-red-50 border border-red-100 rounded-md px-1.5 py-1 leading-snug" dir="auto">
                                  💬 {motif}
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    ) : <span className="text-gray-300 text-xs">—</span>}
                  </td>

                  {/* Date */}
                  <td className="px-4 py-3 text-xs text-gray-500">
                    <div><span className="font-medium text-gray-600">Date ajout:</span><br />{o.dateAdded}</div>
                    <div className="mt-1"><span className="font-medium text-gray-600">Date mise à jour:</span><br />{o.dateUpdated}</div>
                  </td>

                  {/* Validé — interrupteur vert ; le désactiver renvoie la commande en Confirmé */}
                  <td className="px-4 py-3 text-center">
                    <Toggle
                      checked={o.validated !== false}
                      loading={false}
                      onChange={(next) => (next ? activateOrder(o.id) : deactivateOrder(o.id))}
                    />
                  </td>

                  {/* Action */}
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1.5">
                      <button
                        onClick={() => setEditOrderFull(o)}
                        className="p-1.5 rounded bg-blue-100 text-blue-600 hover:bg-blue-200 transition-colors"
                        title="Modifier la commande"
                        aria-label="Modifier"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => setDeliveryOrder(o)}
                        className="p-1.5 rounded bg-amber-100 text-amber-600 hover:bg-amber-200 transition-colors"
                        title="Statut livraison"
                        aria-label="Livraison"
                      >
                        {/* Camion = Ozon ; livreur personnel = colis. */}
                        {/ozon/i.test(delivery) ? <Truck size={13} /> : <Package size={13} />}
                      </button>
                      <button
                        onClick={() => setHistoryOrder(o)}
                        className="p-1.5 rounded bg-purple-100 text-purple-600 hover:bg-purple-200 transition-colors"
                        title="Historique"
                        aria-label="Historique"
                      >
                        <Clock size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>

        {/* Mobile card view (désactivé — on garde le tableau sur mobile) */}
        <div className="hidden">
          {colis.length === 0 ? (
            <div className="py-16 text-center text-gray-400 text-sm flex flex-col items-center gap-2">
              <svg className="w-10 h-10 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>
              <span>Aucun colis dans le pipeline</span>
            </div>
          ) : pagedColis.map((o) => (
            <div key={o.id} className={`bg-white border border-gray-200 rounded-lg p-3 mb-2 mx-3 ${selected.includes(o.id) ? 'ring-2 ring-indigo-400 bg-indigo-50' : isCasa(o.recipient?.city) ? 'border-sky-300 bg-sky-50/70' : ''}`}>
              {/* Top row: checkbox + tracking + badge */}
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={selected.includes(o.id)} onChange={() => toggleSelect(o.id)} className="w-4 h-4 rounded" />
                  <span className="font-mono text-orange-600 font-bold text-sm">{o.trackingNumber || o.id}</span>
                </div>
                <button onClick={() => setEditOrder(o)} className="flex items-center gap-1">
                  <Badge statusKey={o.status} />
                  <ChevronDown size={10} className="text-gray-400" />
                </button>
              </div>
              {/* Middle: client + city */}
              <div className="mb-2">
                <div className="font-bold text-gray-900 text-sm truncate">{o.recipient.name}</div>
                <div className="text-xs text-gray-500">{o.recipient.phone}</div>
                <div className="font-bold text-gray-800 text-xs">{o.recipient.city}</div>
              </div>
              {/* Bottom: price + actions */}
              <div className="flex items-center justify-between">
                <span className="font-bold text-gray-800 text-sm">{Number(o.price || 0).toFixed(2)} DH</span>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => setEditOrderFull(o)} className="p-1.5 rounded bg-blue-100 text-blue-600 hover:bg-blue-200" title="Modifier" aria-label="Modifier">
                    <Pencil size={13} />
                  </button>
                  <button onClick={() => setDeliveryOrder(o)} className="p-1.5 rounded bg-amber-100 text-amber-600 hover:bg-amber-200" title="Livraison" aria-label="Livraison">
                    <Truck size={13} />
                  </button>
                  <button onClick={() => setHistoryOrder(o)} className="p-1.5 rounded bg-purple-100 text-purple-600 hover:bg-purple-200" title="Historique" aria-label="Historique">
                    <Clock size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      </div>

      {tab === 'colis' && (
        <Pagination total={colis.length} page={pgPage} perPage={pgPer} onPageChange={setPgPage} onPerPageChange={setPgPer} />
      )}

      {tab === 'colis' && selected.length > 0 && (
        <ColisBulkActionBar
          selected={selected}
          setSelected={setSelected}
          orders={orders}
          setOrders={setOrders}
          colis={colis}
          onDeleteOrder={onDeleteOrder}
          onBulkFacture={bulkFacture}
        />
      )}

      {showTrash && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setShowTrash(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <Trash2 size={18} className="text-gray-500" />
                <h2 className="font-bold text-gray-900">Corbeille</h2>
                <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full font-semibold">{trashOrders.length}</span>
              </div>
              <button onClick={() => setShowTrash(false)} className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100"><X size={18} /></button>
            </div>
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-gray-100">
              <input
                value={trashSearch}
                onChange={e => setTrashSearch(e.target.value)}
                placeholder="Filtrer (ex: VICT, nom, ville)…"
                className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
              <button
                onClick={handleRestoreAll}
                disabled={restoringAll || !trashFiltered.length}
                className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-colors"
              >
                {restoringAll ? '…' : `Restaurer tout (${trashFiltered.length})`}
              </button>
            </div>
            <div className="overflow-y-auto p-3">
              {trashLoading ? (
                <div className="py-10 text-center text-gray-400 text-sm">Chargement…</div>
              ) : trashFiltered.length === 0 ? (
                <div className="py-10 text-center text-gray-400 text-sm">{trashSearch ? 'Aucun résultat.' : 'Aucune commande supprimée.'}</div>
              ) : trashFiltered.map(o => (
                <div key={o.id} className="flex items-center gap-3 px-3 py-2.5 border border-gray-100 rounded-xl mb-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-orange-600 font-mono">{o.trackingNumber || o.id}</div>
                    <div className="text-sm font-semibold text-gray-800 truncate">{o.recipient?.name || '—'}</div>
                    <div className="text-xs text-gray-500 truncate">{o.recipient?.city} · {Number(o.price || 0).toFixed(2)} DH · {o.dateAdded || ''}</div>
                  </div>
                  <button
                    onClick={() => handleRestore(o.id)}
                    disabled={restoringId === o.id}
                    className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors"
                  >
                    {restoringId === o.id ? '…' : 'Restaurer'}
                  </button>
                  <button
                    onClick={() => handlePurge(o.id)}
                    disabled={restoringId === o.id}
                    title="Supprimer définitivement"
                    className="shrink-0 p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {editOrder && (
        <StatusModal
          order={editOrder}
          onClose={() => setEditOrder(null)}
          onSave={(id, status, note, reportDate) => { handleStatusSave(id, status, note, reportDate); setEditOrder(null); }}
        />
      )}

      {editOrderFull && (
        <OrderModal
          order={editOrderFull}
          onClose={() => setEditOrderFull(null)}
          onSave={saveOrderFull}
        />
      )}

      {deliveryOrder && (
        <DeliveryStatusModal
          key={deliveryOrder.id}
          order={deliveryOrder}
          onClose={() => setDeliveryOrder(null)}
          onSave={(id, newStatus, newNote, newOzTn, ozoneLastStatus) => {
            if (newOzTn || ozoneLastStatus) {
              setOrders(prev => prev.map(o => o.id === id ? { ...o, ...(newOzTn ? { ozoneTracking: newOzTn } : {}), ...(ozoneLastStatus ? { ozoneLastStatus } : {}), ...(newNote !== '' || newStatus !== o.status ? { status: newStatus } : {}) } : o));
            }
            if (newNote !== '' || newStatus !== deliveryOrder?.status) {
              handleStatusSave(id, newStatus, newNote);
            }
            if (!newOzTn) setDeliveryOrder(null);
          }}
        />
      )}

      {historyOrder && (
        <ColisHistoryModal order={historyOrder} onClose={() => setHistoryOrder(null)} />
      )}

      {showScanner && (
        <ScanModal
          orders={colis}
          onFound={(id) => {
            setSelected(prev => [...new Set([...prev, id])]);
            setShowScanner(false);
            const ord = colis.find(o => o.id === id);
            if (ord) setEditOrderFull(ord);
            toast.success('Colis trouvé !');
          }}
          onClose={() => setShowScanner(false)}
        />
      )}

      {/* WhatsApp Notification Popup */}
      {whatsappPopup && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" onKeyDown={e => { if (e.key === 'Escape') setWhatsappPopup(null); }}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 bg-green-50">
              <div className="flex items-center gap-2">
                <svg viewBox="0 0 24 24" className="w-5 h-5 text-green-600 fill-current"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.625.846 5.059 2.284 7.034L.789 23.492a.5.5 0 00.61.61l4.458-1.495A11.952 11.952 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 22c-2.37 0-4.567-.816-6.3-2.183l-.44-.348-2.865.96.96-2.865-.348-.44A9.965 9.965 0 012 12C2 6.477 6.477 2 12 2s10 4.477 10 10-4.477 10-10 10z"/></svg>
                <span className="font-bold text-green-800 text-sm">Envoyer WhatsApp</span>
              </div>
              <button onClick={() => setWhatsappPopup(null)} className="p-1 hover:bg-gray-100 rounded" aria-label="Fermer"><X size={15} className="text-gray-400" /></button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs text-gray-500">Client: <span className="font-bold text-gray-800">{whatsappPopup.name}</span> — {whatsappPopup.orderId}</p>
              <textarea
                value={whatsappPopup.msg}
                onChange={e => setWhatsappPopup(p => ({ ...p, msg: e.target.value }))}
                rows={4}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-300 resize-none"
              />
              <div className="flex gap-2">
                <button
                  onClick={() => setWhatsappPopup(null)}
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
                >
                  Ignorer
                </button>
                <button
                  onClick={() => {
                    // Numéro international (chiffres, 212 sans le 0) + lien wa.me
                    // universel : ouvre la bonne discussion sur WhatsApp ET Business.
                    const d = numeroWaMe(whatsappPopup.phone);
                    window.open(`https://wa.me/${d}?text=${encodeURIComponent(whatsappPopup.msg)}`, '_blank', 'noopener');
                    if (whatsappPopup.markSent) markLivreurSent(whatsappPopup.orderId);
                    setWhatsappPopup(null);
                  }}
                  className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-bold hover:bg-green-700 flex items-center justify-center gap-2"
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/></svg>
                  Envoyer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
