import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import useNoteHistoriqueOzon from '../hooks/useNoteHistoriqueOzon';
import { telephoneWhatsApp, numeroWaMe } from '../lib/telephoneWhatsApp';
import { isAffiliateSource, platformOfSource, platformOf } from '../lib/affiliatePlatforms';
import useDebounce from '../hooks/useDebounce';
import useSearchShortcut from '../hooks/useSearchShortcut';
import Pagination, { paginate } from './Pagination';
import NoteCommande from './orders/NoteCommande';
import { estRelance } from './orders/BadgeRelance';
import {
  Search,
  Filter,
  Printer,
  Upload,
  Download,
  FileText,
  Pencil,
  MessageCircle,
  Phone,
  MapPin,
  Truck,
  CheckCircle2,
  XCircle,
  Copy,
  Plus,
  Check,
  ChevronDown,
  X,
  Trash2,
  History,
  PackagePlus,
  Images,
  AlertTriangle,
  BookmarkPlus,
  Bookmark,
  User,
} from 'lucide-react';
import OrderModal from './OrderModal';
import Toggle from './Toggle';
import PhoneChip from './PhoneChip';
import OzoneModal from './OzoneModal';
import StatusDropdown from './StatusDropdown';
import { useStatuses } from '../contexts/StatusContext';
import { couleurProduit } from '../lib/couleurProduit';
import { reservationEnAttente, dansOngletReserve, statutCorrespond, dateArrivage, arrivageTexte, confirmeeAvecCliente, avecConfirmationCliente } from '../lib/reservation';
import { supabase } from '../lib/supabase';
import { useToast } from './Toast';
import { cloudGet, cloudSet } from '../lib/cloudSettings';
import { loadProducts, loadProductsRemote, saveProducts } from '../data/products';
import { fetchChicProductDetails, fetchChicProducts, createChicOrder, getChicConfig } from '../lib/chicAffiliate';
import { exportToExcel, exportToPDF } from '../lib/exportUtils';
import { buildWhatsappMessage } from '../lib/whatsappTemplates';
import { now } from '../lib/dateUtils';
import { generateVictId, isVictCode } from '../lib/victId';
import { COLIS_PIPELINE_SET } from '../data/colisPipeline';
import { ORDER_TABS } from '../data/orderTabs';
import { recordHistory } from '../lib/orderHistory';
import { decrementerStockManuel, ajusterStockManuelSiConfirmeeModifiee } from '../lib/stockManuel';
import StatusBadge from './orders/StatusBadge';
import HistoryModal from './orders/HistoryModal';
import RemettreStockModal from './orders/RemettreStockModal';
import PhotosWhatsAppModal from './orders/PhotosWhatsAppModal';
import { estImportSheet } from '../lib/colisRetours';
import CustomerHistoryModal from './orders/CustomerHistoryModal';
import StatusChangeModal from './orders/StatusChangeModal';
import NewOrderModal from './orders/NewOrderModal';
import { retirerDuStockBoutique } from '../lib/stockBoutique';



/* `status` conserve le nom historique attendu par le reste du fichier. */
const tabs = ORDER_TABS.map(t => ({ id: t.id, label: t.label, status: t.statuses, reserve: !!t.reserve, pipeline: !!t.pipeline, parLibelle: t.parLibelle || null, relance: !!t.relance, sansRelance: !!t.sansRelance }));

// Seul « confirmé » — la PORTE D'ENTRÉE du circuit colis — peut déclencher
// l'attribution d'un code de suivi. Les statuts suivants (att_ramassage,
// expédié, reçu livreur, livré, échange) appartiennent déjà à la Liste des
// Colis : leur code est connu du transporteur, on n'en fabrique JAMAIS un
// nouveau à ce stade. Les statuts de suivi (pas de réponse, injoignable,
// annulé, reporté…) n'en consomment pas non plus.
const VICT_ON_STATUS = new Set(['confirme']);

const FALLBACK_CITIES = [
  { id: '1', name: 'Casablanca' }, { id: '2', name: 'Rabat' }, { id: '3', name: 'Fès' },
  { id: '4', name: 'Marrakech' }, { id: '5', name: 'Agadir' }, { id: '6', name: 'Tanger' },
  { id: '7', name: 'Meknès' }, { id: '8', name: 'Oujda' }, { id: '9', name: 'Tétouan' },
  { id: '10', name: 'Safi' }, { id: '11', name: 'Kénitra' }, { id: '12', name: 'El Jadida' },
  { id: '13', name: 'Béni Mellal' }, { id: '14', name: 'Témara' }, { id: '15', name: 'Mohammedia' },
  { id: '16', name: 'Nador' }, { id: '17', name: 'Khouribga' }, { id: '18', name: 'Settat' },
  { id: '19', name: 'Berrechid' }, { id: '20', name: 'Dar Bouazza' }, { id: '21', name: 'Boukkoura' },
  { id: '22', name: 'Sala Al Jadida' }, { id: '23', name: 'Tiznit' }, { id: '24', name: 'Larache' },
  { id: '25', name: 'Guercif' }, { id: '26', name: 'Sidi Slimane' }, { id: '27', name: 'Ouarzazate' },
  { id: '28', name: 'Errachidia' }, { id: '29', name: 'Taza' }, { id: '30', name: 'Khemisset' },
];

function getOzoneConfig() {
  try { return JSON.parse(localStorage.getItem('auzone_config') || '{}'); } catch { return {}; }
}

function resolveCityId(cityName, cities) {
  if (!cityName) return null;
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const n = norm(cityName);
  const exact = cities.find((c) => norm(c.name) === n);
  if (exact) return exact.id;
  const partial = cities.find((c) => norm(c.name).includes(n) || n.includes(norm(c.name)));
  return partial ? partial.id : null;
}

function Toast({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-6 right-6 z-50 space-y-2 max-w-sm">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-start gap-3 px-4 py-3 rounded-xl shadow-lg border text-sm ${
            t.type === 'success'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {t.type === 'success'
            ? <CheckCircle2 size={16} className="text-green-500 mt-0.5 shrink-0" />
            : <XCircle size={16} className="text-red-500 mt-0.5 shrink-0" />}
          <div className="flex-1">
            <p className="font-semibold">{t.title}</p>
            {t.body && <p className="text-xs mt-0.5 opacity-80">{t.body}</p>}
          </div>
          <button onClick={() => onDismiss(t.id)} className="opacity-50 hover:opacity-100 ml-1">×</button>
        </div>
      ))}
    </div>
  );
}



/* ─── Bulk Action Bar ─── */
function BulkActionBar({ selected, orders, setOrders, setSelected, onDeleteOrder, currentUser, filtered }) {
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
    // Stock manuel (/store/stock) : ne descend qu'au moment où une commande
    // ENTRE dans "Confirmé" — jamais si elle y était déjà (re-sauvegarde
    // sans changement réel de statut).
    if (newStatus === 'confirme') {
      for (const o of selectedOrders) {
        if (o.status !== 'confirme') decrementerStockManuel(o);
      }
    }
    // Les VICTxxxx sont générés AVANT setOrders : l'updater doit rester pur
    // (StrictMode le ré-exécute et brûlerait/dupliquerait des ids).
    const newIds = new Map();
    if (VICT_ON_STATUS.has(newStatus)) {
      for (const o of orders) {
        // Ancienne série (VICT) OU nouvelle (VICTOURY) : dans les deux cas, la
        // commande a déjà un code, on ne lui en donne pas un second.
        // On teste la PRÉSENCE d'un code, pas sa forme : une commande qui porte
        // déjà un code du transporteur (WC-1959, MIMA3350…) n'en reçoit pas un
        // second, sinon la confirmation écraserait le code connu d'Ozon.
        const alreadyVict = !!String(o.trackingNumber || '').trim() || isVictCode(o.id);
        if (!selected.includes(o.id) || alreadyVict) continue;
        // Plus petit numéro VICTOURY libre parmi les commandes actives.
        newIds.set(o.id, generateVictId(orders));
      }
    }
    setOrders(prev => prev.map(o => {
      if (!selected.includes(o.id)) return o;
      return { ...o, status: newStatus, trackingNumber: newIds.get(o.id) || o.trackingNumber, dateUpdated: ts };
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
    if (!window.confirm(`Supprimer définitivement ${selected.length} commande${selected.length > 1 ? 's' : ''} ?`)) return;
      for (const id of selected) {
      setOrders(prev => prev.filter(o => o.id !== id));
      onDeleteOrder?.(id);
    }
    setSelected([]);
  }

  function bulkExport() {
    const data = selectedOrders;
    const header = ['ID','Nom','Téléphone','Ville','Adresse','Livreur','Produit','Taille','Qty','Prix','Statut','Date ajout'];
    const csvRows = [header.join(',')];
    // Chaque champ est quoté : une virgule dans un nom/produit décalerait les colonnes.
    // Préfixe ' sur =,+,-,@ : empêche Excel d'exécuter le contenu comme formule.
    const q = (v) => {
      let t = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
      return `"${t.replace(/"/g, '""')}"`;
    };
    data.forEach(o => {
      const st = statuses.find(s => s.value === o.status);
      csvRows.push([
        q(o.id), q(o.recipient?.name || ''), q(o.recipient?.phone || ''),
        q(o.recipient?.city || ''), q(o.recipient?.address || ''),
        q(o.recipient?.delivery || ''), q(o.products?.[0]?.name || o.product?.name || ''),
        q(o.products?.[0]?.size || o.product?.size || ''),
        (o.products?.[0]?.qty || o.product?.qty || 1),
        o.price || 0, q(st?.label || o.status), q(o.dateAdded || '')
      ].join(','));
    });
    const blob = new Blob(['﻿' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `selection_${selected.length}_commandes_${new Date().toISOString().slice(0,10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }

  function bulkPrintBordereau() {
    const _e = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const data = selectedOrders;
    const rows = data.map(o => `
      <tr>
        <td style="font-weight:bold;color:#1e3a8a">${_e(o.id)}</td>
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
    <div class="meta">
      Date: <strong>${new Date().toLocaleDateString('fr-MA')}</strong> &nbsp;|&nbsp;
      Nombre de colis: <strong>${data.length}</strong>
    </div>
    <table>
      <thead><tr><th>ID</th><th>Client</th><th>Tél</th><th>Ville</th><th>Adresse</th><th>Produit</th><th>Prix</th><th>Livreur</th></tr></thead>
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

  return (
    <div className="bg-gray-900 border-t border-gray-700 px-6 py-3 flex items-center gap-3 animate-slideUp">
      <div className="flex items-center gap-2 mr-3">
        <span className="bg-blue-600 text-white text-xs font-black px-2.5 py-1 rounded-full">{selected.length}</span>
        <span className="text-sm font-semibold text-white">sélectionnée{selected.length > 1 ? 's' : ''}</span>
      </div>

      <div className="h-6 w-px bg-gray-600 mx-1" />

      {/* Change Status */}
      <div className="relative" ref={statusRef}>
        <button onClick={() => { setShowStatus(o => !o); setShowLivreur(false); }}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors">
          <CheckCircle2 size={13} /> Changer statut <ChevronDown size={11} />
        </button>
        {showStatus && (
          <div className="absolute bottom-full mb-2 left-0 bg-white border border-gray-200 rounded-xl shadow-2xl w-56 max-h-64 overflow-y-auto z-50">
            {statuses.filter(s => s.showInCommandes !== false).map(s => (
              <button key={s.value} onClick={() => bulkChangeStatus(s.value)}
                className="w-full text-left px-4 py-2.5 text-sm hover:bg-gray-50 text-gray-700 border-b border-gray-50 last:border-0 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color || '#6B7280' }} />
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

      {/* Export CSV */}
      <button onClick={bulkExport}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs font-semibold transition-colors">
        <Download size={13} /> Exporter
      </button>

      <div className="ml-auto flex items-center gap-2">
        {/* Delete */}
        <button onClick={bulkDelete}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold transition-colors">
          <Trash2 size={13} /> Supprimer
        </button>

        {/* Deselect */}
        <button onClick={() => setSelected([])}
          className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-500 text-gray-300 hover:bg-gray-700 rounded-lg text-xs font-semibold transition-colors">
          <X size={13} /> Annuler
        </button>
      </div>
    </div>
  );
}

/* Code promo utilisé par la boutique (« RETOUR30 −30 DH »), lu dans
   recipient.promo ou, à défaut, dans la note « Code promo X (−N DH) ». */
function promoCommande(order) {
  const m = /Code promo (\S+)(?: \(−(\d+(?:[.,]\d+)?) DH\))?/.exec(order.note || '');
  const code = order.recipient?.promo || m?.[1];
  if (!code) return '';
  return m?.[2] ? `${code} −${m[2]} DH` : code;
}

export default function OrdersPage({ activeTab, setActiveTab, externalOrders, setExternalOrders, isLoading, onDeleteOrder, currentUser, unreserveDeletedIds }) {
  const { statuses } = useStatuses();
  const orders = externalOrders;
  // À confirmer / Relance / Confirmé : historique Ozon du client (Livré · Retourné) ajouté tout seul à la note.
  useNoteHistoriqueOzon(externalOrders, setExternalOrders, ['confirme', 'a_confirmer', 'relance'].includes(activeTab));
  function setOrders(updater) {
    setExternalOrders(updater);
  }

  /* NB: le VICT est attribué au moment du changement de statut (confirmation /
     expédition), voir bulkChangeStatus et le StatusChangeModal onSave. On NE fait
     PAS de backfill de masse au montage : cela déclenchait des milliers d'écritures
     d'un coup (appli qui rame / compteur VICT qui explose) et faisait disparaître
     certaines commandes confirmées de l'onglet. */
  const toast = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const searchRef = useRef(null);
  useSearchShortcut(searchRef);

  useEffect(() => {
    const handler = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const idx = tabs.findIndex(t => t.id === activeTab);
      if (e.key === 'ArrowRight') setActiveTab(tabs[(idx + 1) % tabs.length].id);
      if (e.key === 'ArrowLeft')  setActiveTab(tabs[(idx - 1 + tabs.length) % tabs.length].id);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeTab, setActiveTab]);
  const [pgPage, setPgPage] = useState(1);
  const [pgPer, setPgPer] = useState(10);
  const [selected, setSelected] = useState([]);
  const [editOrder, setEditOrder] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [ozoneOrder, setOzoneOrder] = useState(null);
  const [ozoneOpen, setOzoneOpen] = useState(false);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [statusDropdown, setStatusDropdown] = useState(null); /* { order, anchor } */
  const [whatsappPopup, setWhatsappPopup] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [modifiedIds, setModifiedIds] = useState(new Set());
  const [historyOrder, setHistoryOrder] = useState(null);
  const [stockOrder, setStockOrder] = useState(null);
  const [photosOrder, setPhotosOrder] = useState(null);
  const [customerHistory, setCustomerHistory] = useState(null);
  const [chicSending, setChicSending] = useState(null);

  /* Produits venant d'une plateforme d'affiliation, toutes plateformes
     confondues : la plateforme visée se déduit ensuite de `source`. */
  const [chicProducts, setChicProducts] = useState(() => {
    return loadProducts().filter(p => isAffiliateSource(p.source));
  });
  useEffect(() => {
    const local = loadProducts().filter(p => isAffiliateSource(p.source));
    if (local.length > 0) setChicProducts(local);
    loadProductsRemote().then(remote => {
      const chic = (remote || []).filter(p => isAffiliateSource(p.source));
      if (chic.length > chicProducts.length) setChicProducts(chic);
    }).catch(() => { /* le local suffit */ });
  }, []);

  function isChicOrder(order) {
    const prods = order.products?.length ? order.products : [order.product];
    return prods.some(p => p?.name && chicProducts.find(cp =>
      cp.name?.toLowerCase().trim() === p.name.toLowerCase().trim()
    ));
  }

  function getChicProductForOrder(order) {
    const prods = order.products?.length ? order.products : [order.product];
    for (const p of prods) {
      if (!p?.name) continue;
      const cp = chicProducts.find(cp =>
        cp.name?.toLowerCase().trim() === p.name.toLowerCase().trim()
      );
      if (cp) return { chicProd: cp, orderProd: p };
    }
    return null;
  }

  async function forwardToChic(order) {
    const match = getChicProductForOrder(order);
    if (!match) { toast.error('Produit d’affiliation non trouvé'); return; }
    /* La plateforme vient du produit lui-même : envoyer une commande Bouait
       avec la session Chic échouerait, ou pire, créerait la commande au mauvais
       endroit. */
    const plat = platformOfSource(match.chicProd.source);
    const P = platformOf(plat);
    const config = getChicConfig(plat);
    if (!config) { toast.error(`${P.label} non configuré — allez dans la page ${P.label}`); return; }
    setChicSending(order.id);
    try {
      let chicId = match.chicProd.chicId;
      if (!chicId) {
        const chicList = await fetchChicProducts(plat);
        const normalize = s => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
        const prodName = normalize(match.chicProd.name);
        const found = (chicList.data || []).find(cp => normalize(cp.name) === prodName)
          || (chicList.data || []).find(cp => normalize(cp.name).includes(prodName) || prodName.includes(normalize(cp.name)));
        if (!found?.chicId) { toast.error(`Produit "${match.chicProd.name}" non trouvé sur ${P.host}`); setChicSending(null); return; }
        chicId = found.chicId;
        const prods = loadProducts().map(p =>
          p.id === match.chicProd.id ? { ...p, chicId } : p
        );
        saveProducts(prods);
      }
      const details = await fetchChicProductDetails(chicId, plat);
      const villeMatch = details.cities.find(c =>
        c.name.toLowerCase().includes((order.recipient?.city || '').toLowerCase())
      );

      await createChicOrder({
        token: details.token,
        productId: details.productId,
        size: match.orderProd.size || (details.sizes[0] || ''),
        color: details.colors[0]?.id || '',
        quantity: match.orderProd.qty || 1,
        recipientPrice: order.price || 0,
        recipient: order.recipient?.name || '',
        phone: order.recipient?.phone || '',
        villeId: villeMatch?.id || (details.cities[0]?.id || ''),
        fraisLivraison: '',
        address: order.recipient?.address || '',
        comment: `Commande ${order.id}`,
      }, plat);

      setOrders(prev => prev.map(o => o.id === order.id ? { ...o, chicForwarded: true } : o));
      toast.success(`Commande ${order.id} envoyée à ${P.label} !`);
    } catch (e) {
      toast.error('Erreur: ' + e.message);
    } finally {
      setChicSending(null);
    }
  }

  /* ── Advanced filter ── */
  const [filterOpen, setFilterOpen] = useState(false);
  const [livreurOpen, setLivreurOpen] = useState(false);
  const livreurRef = useRef(null);
  const emptyFilter = { livreur: '', ville: '', produit: '', dateFrom: '', dateTo: '', status: '' };
  const [filterForm, setFilterForm] = useState(emptyFilter);
  const [appliedFilter, setAppliedFilter] = useState(emptyFilter);
  const isFilterActive = Object.values(appliedFilter).some(v => v !== '');
  function applyFilter() { setAppliedFilter({ ...filterForm }); setFilterOpen(false); }
  function resetFilter() { setFilterForm(emptyFilter); setAppliedFilter(emptyFilter); setLivreurOpen(false); }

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
    // "JJ/MM/AAAA" ou "JJ/MM/AAAA HH:mm(:ss)" — on lit aussi l'heure pour un tri précis.
    const m = String(str).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : null;
  }
  React.useEffect(() => {
    if (!livreurOpen) return;
    function handler(e) { if (livreurRef.current && !livreurRef.current.contains(e.target)) setLivreurOpen(false); }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [livreurOpen]);

  const currentStatusRaw = tabs.find((t) => t.id === activeTab)?.status || 'nouveau';
  const currentStatuses = Array.isArray(currentStatusRaw) ? currentStatusRaw : [currentStatusRaw];
  const ongletReserve = !!tabs.find((t) => t.id === activeTab)?.reserve;
  const ongletPipeline = !!tabs.find((t) => t.id === activeTab)?.pipeline;
  const ongletParLibelle = tabs.find((t) => t.id === activeTab)?.parLibelle || null;
  const ongletRelance = !!tabs.find((t) => t.id === activeTab)?.relance;
  const ongletSansRelance = !!tabs.find((t) => t.id === activeTab)?.sansRelance;


  const isCasa = (city) => {
    if (!city) return false;
    const c = city.toLowerCase().replace(/[\s\-]/g, '');
    return ['casa','casablanca','كازا','كازابلانكا','الدارالبيضاء','الدار البيضاء','dar el beida','darelbeida'].some(k => c.includes(k.replace(/[\s\-]/g, '')));
  };

  const duplicateGroups = useMemo(() => {
    const today = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const byPhone = {};
    orders.forEach(o => {
      // Ne détecter les doublons que parmi les commandes à confirmer (nouvelles) :
      // celles déjà dans la Liste des Colis (validées / avec suivi) sont exclues.
      const inColisPipeline = COLIS_PIPELINE_SET.has(o.status) || !!(o.trackingNumber && o.validated);
      if (inColisPipeline || reservationEnAttente(o)) return;
      const phone = o.recipient?.phone?.replace(/\s/g, '');
      const day = o.dateAdded?.split(' ')[0] || '';
      if (!phone || day !== today) return;
      if (!byPhone[phone]) byPhone[phone] = [];
      byPhone[phone].push(o);
    });
    return Object.entries(byPhone).filter(([, arr]) => arr.length > 1).map(([phone, arr]) => ({ phone, orders: arr }));
  }, [orders]);

  const filtered = useMemo(() => {
    const af = appliedFilter;
    const _list = orders.filter((o) => {
      /* Orders in the colis pipeline must NOT appear in order tabs.
         Une commande « Reporté » validée (reportée DEPUIS la Liste des Colis)
         reste un colis et n'apparaît donc pas ici ; une « Reporté » non validée
         (reportée depuis À Confirmer) reste dans l'onglet Reporté. */
      const inColisPipeline = COLIS_PIPELINE_SET.has(o.status)
        || !!(o.trackingNumber && o.validated);
      // Onglet « En attente ramassage » : ces colis-là restent visibles ici.
      if (inColisPipeline && !ongletPipeline) return false;
      // Onglet « Réservé » : réservations du site en attente + commandes mises
      // à la main dans un statut « Réservé ». Ailleurs, les réservations du
      // site restent hors de « À Confirmer » tant que la marchandise n'est pas là.
      if (ongletParLibelle) {
        if (!statutCorrespond(o.status, statuses, ongletParLibelle)) return false;
      } else if (ongletReserve) {
        if (!dansOngletReserve(o, statuses)) return false;
      } else {
        if (!currentStatuses.includes(o.status)) return false;
        if (reservationEnAttente(o)) return false;
        if (ongletRelance && !estRelance(o)) return false;
        if (ongletSansRelance && estRelance(o)) return false;
      }
      /* Search */
      const q = debouncedSearch.toLowerCase();
      // On cherche AUSSI sur le code de suivi : c'est le numéro affiché à l'écran
      // (trackingNumber || id), donc celui que l'utilisateur recopie.
      if (q && !o.id.toLowerCase().includes(q)
            && !(o.trackingNumber || '').toLowerCase().includes(q)
            && !(o.recipient?.name || '').toLowerCase().includes(q)
            && !(o.recipient?.phone || '').includes(q)
            && !(o.products?.[0]?.name || o.product?.name || '').toLowerCase().includes(q)) return false;
      /* Advanced filters */
      if (af.status && o.status !== af.status) return false;
      if (af.livreur && !(o.recipient.delivery || '').toLowerCase().includes(af.livreur.toLowerCase())) return false;
      if (af.ville && !(o.recipient.city || '').toLowerCase().includes(af.ville.toLowerCase())) return false;
      if (af.produit) {
        const prods = o.products?.length ? o.products : [o.product];
        if (!prods.some(p => p?.name?.toLowerCase().includes(af.produit.toLowerCase()))) return false;
      }
      if (af.dateFrom || af.dateTo) {
        const d = parseFrDate(o.dateAdded);
        if (d) {
          if (af.dateFrom && d < new Date(af.dateFrom + 'T00:00:00')) return false;
          if (af.dateTo && d > new Date(af.dateTo + 'T23:59:59')) return false;
        }
      }
      return true;
    });
    // Tri : dernière commande MISE À JOUR en tête (date de màj, sinon date d'ajout).
    const ts = (o) => { const d = parseFrDate(o.dateUpdated) || parseFrDate(o.dateAdded); return d ? d.getTime() : 0; };
    return _list.sort((a, b) => ts(b) - ts(a));
  }, [orders, currentStatuses, ongletReserve, ongletPipeline, ongletParLibelle, ongletRelance, ongletSansRelance, statuses, debouncedSearch, appliedFilter, modifiedIds]);

  /* ── Relance : reportées dont la date de rappel est atteinte ── */
  const isDueForRelance = (o) => {
    if (o.status !== 'reporter' || !o.reportDate) return false;
    const d = new Date(o.reportDate + (o.reportDate.length <= 10 ? 'T23:59:59' : ''));
    return !isNaN(d.getTime()) && d <= new Date();
  };
  const dueRelance = useMemo(
    () => (activeTab === 'reporter' ? filtered.filter(isDueForRelance) : []),
    [filtered, activeTab]
  );
  /* Dans l'onglet Reporté, les commandes à relancer passent en tête (plus ancienne d'abord). */
  const displayList = useMemo(() => {
    if (activeTab !== 'reporter' || !dueRelance.length) return filtered;
    const due = new Set(dueRelance.map(o => o.id));
    return [...filtered].sort((a, b) => {
      const da = due.has(a.id), db = due.has(b.id);
      if (da !== db) return da ? -1 : 1;
      if (da && db) return String(a.reportDate || '').localeCompare(String(b.reportDate || ''));
      return 0;
    });
  }, [filtered, dueRelance, activeTab]);

  const maxPage = Math.max(1, Math.ceil(filtered.length / pgPer));
  useEffect(() => {
    if (pgPage > maxPage && filtered.length > 0) setPgPage(maxPage);
  }, [pgPage, maxPage, filtered.length]);
  const paged = useMemo(() => paginate(displayList, Math.min(pgPage, maxPage), pgPer), [displayList, pgPage, maxPage, pgPer]);

  function toggleSelect(id) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAll() {
    const pageIds = paged.map((o) => o.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
    if (allSelected) {
      setSelected((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelected((prev) => [...new Set([...prev, ...pageIds])]);
    }
  }

  function addToast(type, title, body) {
    const id = Date.now();
    setToasts((p) => [...p, { id, type, title, body }]);
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), 6000);
  }

  function openOzone(order) {
    setOzoneOrder(order);
    setOzoneOpen(true);
  }

  /* Une commande dont le sort est déjà connu n'a plus de trajet à faire : elle
     a été livrée, refusée, annulée ou échangée, souvent saisie après coup. */
  const SORT_CONNU = new Set(['livre', 'refuse', 'annule', 'change', 'echange_recu', 'retour_recu']);

  /* Valider, c'est deux choses distinctes selon le moment.
   *
   * Pour une commande qui part : créer le colis chez le transporteur et la
   * pousser vers le ramassage. Pour une commande déjà terminée : simplement la
   * reconnaître comme facturable.
   *
   * Le bouton ne connaissait que le premier cas. Une commande livrée chez Ozon
   * ouvrait donc la fenêtre de création d'un colis — pour une livraison déjà
   * faite — et le bouton restait sans effet ; celle d'un autre livreur serait
   * repartie en « attente de ramassage ». Dans les deux cas elle ne pouvait
   * jamais entrer dans une facture. */
  function validerCommande(order) {
    if (order.validated) return;
    const livreur = (order.recipient?.delivery || '').trim();
    // Bloquer le passage vers la Liste des Colis sans livreur.
    if (!livreur) {
      addToast('error', 'Aucun livreur', `Impossible de valider ${order.id} : assignez un livreur d'abord`);
      return;
    }
    if (SORT_CONNU.has(order.status)) {
      // Le statut est conservé tel quel : il est le résultat, pas une étape.
      setOrders(prev => prev.map(o => (o.id === order.id ? { ...o, validated: true, dateUpdated: now() } : o)));
      addToast('success', `Commande ${order.id} validée`, 'Elle peut maintenant être facturée');
      return;
    }
    if (livreur.toLowerCase().includes('ozon')) { openOzone(order); return; }
    setOrders(prev => prev.map(o => (o.id === order.id ? { ...o, validated: true, status: 'att_ramassage', dateUpdated: now() } : o)));
    addToast('success', `Commande ${order.id} validée`, 'Déplacée vers Liste des Colis');
  }

  function handleOzoneSuccess(orderId, ozoneTracking) {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, validated: true, trackingNumber: ozoneTracking || o.trackingNumber, ozoneTracking: ozoneTracking, status: 'att_ramassage', dateUpdated: now() } : o
      )
    );
    addToast('success', `Colis créé — ${ozoneTracking}`, 'Commande déplacée vers En suivi');
    setOzoneOpen(false);
  }

  function openEdit(order) {
    setEditOrder(order);
    setModalOpen(true);
  }

  function saveOrder(updated) {
    const prev = orders.find(o => o.id === updated.id);
    if (prev && prev.status !== updated.status) {
      // (Le changement de statut est journalisé centralement dans App.jsx.)
      // Stock manuel (/store/stock) : décrémenté uniquement à l'entrée dans "Confirmé".
      if (updated.status === 'confirme') decrementerStockManuel(updated);
    } else if (prev) {
      // Statut inchangé (déjà "Confirmé") mais les produits/quantités ont pu
      // changer dans ce même formulaire (le client rajoute une pièce, par
      // exemple) : ajuste alors le stock manuel de la différence de pièces.
      ajusterStockManuelSiConfirmeeModifiee(prev, updated);
    }
    // `delivery` est une CHAÎNE (nom du livreur), pas un objet : comparer `.nom`
    // renvoyait toujours undefined === undefined, donc aucun changement n'était tracé.
    if (prev && prev.recipient?.delivery !== updated.recipient?.delivery) {
      const livreurNote = `Livreur: ${prev.recipient?.delivery || '—'} → ${updated.recipient?.delivery || '—'}`;
      recordHistory(updated.id, updated.status, currentUser, null, livreurNote);
    }
    // Ne pas figer l'ID de commande comme numéro de suivi : l'affichage utilise
    // déjà `trackingNumber || id` en repli. Sinon ce placeholder (WC-xxxx)
    // masque le vrai numéro de suivi Ozon lors de la création du colis.
    setModifiedIds(prev => new Set([...prev, updated.id]));
    // Confirmée depuis le crayon (statut choisi dans le formulaire) : même
    // règle que le changement de statut rapide — un code VICT si la commande
    // n'en a encore aucun. Sans ça une commande du site restait affichée
    // « VS-… » une fois confirmée. Réenregistrer une commande déjà confirmée
    // sans code lui en donne un aussi (rattrapage). Généré avant setOrders.
    const sansCode = !String(updated.trackingNumber || '').trim() && !isVictCode(updated.id);
    const vict = VICT_ON_STATUS.has(updated.status) && sansCode ? generateVictId(orders) : null;
    // Rafraîchir la date de mise à jour pour que la commande éditée remonte en tête
    // (tri par dernière màj) et que le nouveau timestamp soit synchronisé en base.
    setOrders((prev) => prev.map((o) => (o.id === updated.id
      ? { ...updated, trackingNumber: vict || updated.trackingNumber, dateUpdated: now() } : o)));
    setModalOpen(false);
  }

  function exportOrdersCSV(data) {
    const header = ['ID','Nom','Téléphone','Ville','Adresse','Livreur','Produit','Prix','Statut','Date ajout'];
    const csvRows = [header.join(',')];
    // Préfixe ' sur =,+,-,@ : empêche Excel d'exécuter le contenu comme formule.
    const q = (v) => {
      let t = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
      return `"${t.replace(/"/g, '""')}"`;
    };
    data.forEach(o => {
      const st = statuses.find(s => s.value === o.status);
      csvRows.push([
        q(o.id), q(o.recipient?.name || ''), q(o.recipient?.phone || ''),
        q(o.recipient?.city || ''), q(o.recipient?.address || ''),
        q(o.recipient?.delivery || ''), q(o.products?.[0]?.name || o.product?.name || ''),
        o.price || 0, q(st?.label || o.status), q(o.dateAdded || '')
      ].join(','));
    });
    const blob = new Blob(['﻿' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `commandes_${activeTab}_${new Date().toISOString().slice(0,10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }

  const activeTabLabel = tabs.find((t) => t.id === activeTab)?.label || '';

  if (isLoading) return (
    <div className="flex flex-col h-full p-4 gap-3 animate-pulse">
      <div className="h-9 w-64 bg-gray-200 rounded-lg" />
      <div className="h-10 w-full bg-gray-200 rounded-xl" />
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="h-14 w-full bg-gray-200 rounded-xl" />
      ))}
    </div>
  );

  return (
    <div className="flex flex-col h-full">
      {activeTab === 'a_confirmer' && duplicateGroups.length > 0 && (
        <div className="mx-4 mt-2 mb-0 p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
          <div className="flex items-center gap-2 font-bold mb-1">
            <AlertTriangle size={16} /> Commandes en double détectées aujourd'hui
          </div>
          {duplicateGroups.map(g => (
            <p key={g.phone} className="text-xs ml-6">
              📞 {g.phone} — {g.orders.length} commandes ({g.orders.map(o => o.id).join(', ')})
            </p>
          ))}
        </div>
      )}
      {activeTab === 'reporter' && dueRelance.length > 0 && (
        <div className="mx-4 mt-2 mb-0 p-3 bg-orange-50 border border-orange-300 rounded-xl text-sm text-orange-800">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle size={16} />
            📞 {dueRelance.length} commande{dueRelance.length > 1 ? 's' : ''} à relancer aujourd'hui — affichée{dueRelance.length > 1 ? 's' : ''} en tête de liste
          </div>
        </div>
      )}
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 sm:px-6 py-3 pl-16 sm:pl-6 flex items-center flex-wrap gap-x-3 gap-y-2">
        <span className="font-bold text-gray-700 text-base mr-2">{activeTabLabel}</span>
        <span className="text-xs font-semibold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full mr-2">{filtered.length}</span>
        <div className="relative flex items-center flex-1 max-w-xs">
          <input
            type="text"
            placeholder="Rechercher une commande... (/)"
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-3 pr-10 py-1.5 border border-gray-300 rounded-l-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
          />
          <button className="px-3 py-[7px] bg-blue-600 text-white rounded-r-md hover:bg-blue-700 transition">
            <Search size={16} />
          </button>
        </div>
        <div className="w-full sm:w-auto sm:ml-auto flex flex-wrap items-center justify-end gap-2">
          <button
            onClick={() => setFilterOpen(o => !o)}
            className={`p-2 rounded-md border text-sm font-medium transition-colors ${
              isFilterActive
                ? 'border-indigo-400 bg-indigo-50 text-indigo-600'
                : filterOpen
                ? 'border-gray-400 bg-gray-100 text-gray-700'
                : 'border-gray-200 text-gray-500 hover:bg-gray-50'
            }`}
            title="Filtre avancé"
          >
            <Filter size={14} />
          </button>
          <button onClick={() => exportOrdersCSV(filtered)} className="p-2 rounded-lg border border-emerald-100 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors" title="Exporter CSV">
            <Upload size={14} />
          </button>
          <button onClick={() => exportToExcel(filtered, `commandes_${activeTab}_${new Date().toISOString().slice(0,10)}`)} className="p-2 rounded-lg border border-teal-100 bg-teal-50 text-teal-600 hover:bg-teal-100 transition-colors" title="Exporter Excel">
            <Download size={14} />
          </button>
          <button onClick={() => { if (exportToPDF(filtered, `commandes_${activeTab}`) === false) toast.error('Popup bloquée — autorisez les popups pour ce site.'); }} className="p-2 rounded-lg border border-rose-100 bg-rose-50 text-rose-500 hover:bg-rose-100 transition-colors" title="Exporter PDF">
            <FileText size={14} />
          </button>
          <button
            onClick={() => setNewOrderOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 text-sm font-semibold"
            title="Nouvelle commande"
          >
            <Plus size={14} /> Nouveau
          </button>
        </div>
      </div>

      {/* Advanced Filter Panel */}
      {filterOpen && (() => {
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
                    {statuses.filter(s => s.showInCommandes !== false).map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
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
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-3">
                {/* Plage sur la date d'ajout */}
                <div>
                  <label className="block text-xs text-gray-500 font-semibold mb-1">Date d'ajout — du</label>
                  <input type="date" value={filterForm.dateFrom} onChange={e => setFilterForm(p => ({ ...p, dateFrom: e.target.value }))} className="w-full bg-white border border-gray-300 rounded px-2 py-1.5 text-xs text-gray-800 focus:outline-none focus:border-blue-400" />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 font-semibold mb-1">Date d'ajout — au</label>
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

      {/* Table (défilable horizontalement, comme Liste des Colis) */}
      <div className="flex-1 overflow-auto px-4 pb-4">
        <div className="cadre-commandes border border-gray-200 rounded-xl overflow-x-auto shadow-sm">
        <table className="entete-commandes w-full text-sm table-fixed border-collapse min-w-[1120px]">
          <colgroup>
            <col style={{ width: '44px' }} /><col style={{ width: '220px' }} /><col style={{ width: '220px' }} />
            <col style={{ width: '100px' }} /><col style={{ width: '150px' }} /><col style={{ width: '200px' }} />
            <col style={{ width: '150px' }} /><col style={{ width: '80px' }} /><col style={{ width: '96px' }} />
          </colgroup>
          <thead className="bg-gray-50 border-b border-gray-200 sticky top-0 z-10">
            <tr>
              <th className="px-4 py-3">
                <input
                  type="checkbox"
                  checked={paged.length > 0 && paged.every((o) => selected.includes(o.id))}
                  onChange={toggleAll}
                  className="w-4 h-4 rounded"
                />
              </th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Destinataire</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Produits</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Prix</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">État</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Note</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Date</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Validé</th>
              <th className="px-4 py-3 text-left font-semibold text-gray-600">Action</th>
            </tr>
          </thead>
        </table>
        <div>
        <table className="cartes-commandes w-full text-sm table-fixed border-separate border-spacing-y-1 min-w-[1120px] [&_tbody_td]:align-middle">
          <colgroup>
            <col style={{ width: '44px' }} /><col style={{ width: '220px' }} /><col style={{ width: '220px' }} />
            <col style={{ width: '100px' }} /><col style={{ width: '150px' }} /><col style={{ width: '200px' }} />
            <col style={{ width: '150px' }} /><col style={{ width: '80px' }} /><col style={{ width: '96px' }} />
          </colgroup>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={9} className="text-center py-16 text-gray-400">
                  <div className="flex flex-col items-center gap-2">
                    <svg className="w-10 h-10 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-2.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" /></svg>
                    <span className="text-sm">Aucune commande trouvée</span>
                  </div>
                </td>
              </tr>
            )}
            {paged.map((order, idx) => (
              <tr
                key={order.id}
                className={`border rounded-xl transition-all ${
                  selected.includes(order.id)
                    ? 'bg-indigo-50 border-indigo-300 shadow-sm'
                    : isCasa(order.recipient?.city)
                      ? 'bg-sky-50/70 border-sky-300 hover:bg-sky-100/60'
                      : 'bg-white border-gray-200 hover:border-blue-300 hover:shadow-sm'
                }`}
              >
                {/* Checkbox */}
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selected.includes(order.id)}
                    onChange={() => toggleSelect(order.id)}
                    className="w-4 h-4 rounded"
                  />
                </td>

                {/* Destinataire */}
                <td className="px-4 py-4 min-w-[220px]">
                  <div className="text-sm font-bold text-orange-600 font-mono mb-1">{order.trackingNumber || order.id}</div>
                  <button onClick={() => setCustomerHistory(order.recipient.phone)} className="text-base font-bold text-gray-900 max-w-[220px] truncate hover:text-blue-600 hover:underline cursor-pointer text-left">{order.recipient.name}</button>
                  <div className="text-sm text-gray-500 mt-0.5 break-words">{order.recipient.address}</div>
                  <div className="text-sm font-bold text-gray-800">{order.recipient.city}</div>
                  <PhoneChip phone={order.recipient?.phone} whatsapp={telephoneWhatsApp(order)} allOrders={externalOrders} />
                  {order.recipient.delivery && (
                    <div className="mt-1.5 flex items-center gap-1 text-xs font-medium text-gray-500">
                      {/* Camion = livraison Ozon uniquement ; livreur personnel = icône personne. */}
                      {/ozon/i.test(order.recipient.delivery) ? <Truck size={11} /> : <User size={11} />}
                      <span>{order.recipient.delivery}</span>
                    </div>
                  )}
                </td>

                {/* Produits */}
                <td className="px-4 py-4 min-w-[180px]">
                  {(order.products?.length > 0 ? order.products : [order.product]).map((p, i) => p && (
                    <div key={i} className="text-sm leading-relaxed mb-0.5 break-words">
                      <span className="font-semibold" style={{ color: couleurProduit(p.name) }}>{p.name}</span>
                      {p.color && <span className="ml-1 text-sm font-semibold text-blue-600">{p.color}</span>}
                      {p.size && <span className="ml-1 text-sm text-gray-600">- {p.size}</span>}
                      <div className="text-sm text-gray-500">({p.qty || 1}x)</div>
                    </div>
                  ))}
                </td>

                {/* Prix */}
                <td className="px-4 py-4 min-w-[100px]">
                  <div className="font-extrabold text-gray-900 text-xl">
                    {Number(order.price || 0).toLocaleString('fr-MA', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-sm font-semibold text-gray-500">DH</div>
                </td>

                {/* État — click to change */}
                <td className="px-4 py-3">
                  <div className="flex flex-col items-start gap-1.5">
                    <button
                      onClick={() => setStatusDropdown({ order })}
                      className="cursor-pointer hover:opacity-80 transition-opacity"
                    >
                      <StatusBadge status={order.status} reportDate={order.reportDate} relance={estRelance(order)} source={order.recipient?.source} />
                    </button>
                    {order.whatsapp && (
                      <span className="flex items-center gap-1 text-xs text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                        <MessageCircle size={10} /> WA
                      </span>
                    )}
                  </div>
                </td>

                {/* Note */}
                <td className="px-4 py-3 max-w-[220px]">
                  {reservationEnAttente(order) && (
                    <div className="flex flex-col gap-1.5 mb-2">
                      <span className="self-start text-[11px] font-bold text-white bg-violet-600 rounded-full px-2 py-0.5">
                        ⏳ Réservé{arrivageTexte(dateArrivage(order)) && ` · arrivage ${arrivageTexte(dateArrivage(order))}`}
                      </span>
                      <button type="button"
                        onClick={() => saveOrder(avecConfirmationCliente(order, !confirmeeAvecCliente(order)))}
                        title="La cliente est d'accord : la commande reste ici jusqu'à l'arrivage, puis passez-la en Confirmé"
                        className={`self-start text-[11px] font-semibold rounded-full px-2 py-0.5 border ${confirmeeAvecCliente(order)
                          ? 'bg-green-600 text-white border-green-600'
                          : 'bg-white text-green-700 border-green-300 hover:bg-green-50'}`}>
                        {confirmeeAvecCliente(order) ? '✓ Confirmée avec la cliente' : '☐ Confirmer avec la cliente'}
                      </button>
                    </div>
                  )}
                  {(order.note || order.noteLivraison) ? (
                    <div className="flex flex-col gap-2">
                      {promoCommande(order) && (
                        <span className="self-start text-[11px] font-bold text-white bg-red-600 rounded-full px-2 py-0.5" title="Commande passée avec un code promo">
                          🎁 {promoCommande(order)}
                        </span>
                      )}
                      <NoteCommande note={order.note} noteLivraison={order.noteLivraison} />
                    </div>
                  ) : (
                    <span className="text-gray-300 text-xs">—</span>
                  )}
                </td>

                {/* Date */}
                <td className="px-4 py-3 min-w-[140px]">
                  <div className="text-xs text-gray-500">
                    <span className="font-medium text-gray-600">Date ajout:</span>
                    <br />
                    {order.dateAdded}
                  </div>
                  <div className="text-xs text-gray-500 mt-1">
                    <span className="font-medium text-gray-600">Date mise à jour:</span>
                    <br />
                    {order.dateUpdated}
                  </div>
                </td>

                {/* Validé → Envoyer à Ozon */}
                <td className="px-4 py-3">
                  <Toggle
                    checked={!!order.validated}
                    loading={false}
                    onChange={() => validerCommande(order)}
                  />
                  {order.trackingNumber && (
                    <span className="text-xs text-blue-600 font-mono block mt-1 max-w-[70px] truncate" title={order.trackingNumber}>
                      {order.trackingNumber}
                    </span>
                  )}
                </td>

                {/* Action */}
                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1.5">
                    {isChicOrder(order) && !order.chicForwarded && (
                      <button
                        onClick={() => forwardToChic(order)}
                        disabled={chicSending === order.id}
                        className="px-2 py-1 text-xs bg-orange-100 text-orange-700 rounded hover:bg-orange-200 transition-colors disabled:opacity-50 whitespace-nowrap"
                        title="Envoyer à Chic Affiliate"
                      >
                        {chicSending === order.id ? '...' : '📦 Chic'}
                      </button>
                    )}
                    {order.chicForwarded && (
                      <span className="px-2 py-1 text-xs bg-green-50 text-green-600 rounded whitespace-nowrap">✅ Chic</span>
                    )}
                    <button
                      onClick={() => openEdit(order)}
                      className="p-1.5 rounded bg-blue-100 text-blue-600 hover:bg-blue-200 transition-colors"
                      title="Modifier" aria-label="Modifier"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={() => setPhotosOrder(order)}
                      className="p-1.5 rounded bg-green-100 text-green-700 hover:bg-green-200 transition-colors"
                      title="Envoyer les photos sur WhatsApp" aria-label="Photos WhatsApp"
                    >
                      <Images size={13} />
                    </button>
                    <button
                      onClick={() => setHistoryOrder(order)}
                      className="p-1.5 rounded bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors"
                      title="Historique" aria-label="Historique"
                    >
                      <History size={13} />
                    </button>
                    {!estImportSheet(order) && (
                      <button
                        onClick={() => setStockOrder(order)}
                        className={`p-1.5 rounded transition-colors ${order.recipient?.stockRemis ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-amber-100 text-amber-700 hover:bg-amber-200'}`}
                        title={order.recipient?.stockRemis ? `Déjà remis en stock le ${order.recipient.stockRemis.le}` : 'Remettre en stock'} aria-label="Remettre en stock"
                      >
                        <PackagePlus size={13} />
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (window.confirm(`Supprimer la commande ${order.id} ?`)) {
                          setOrders(prev => prev.filter(o => o.id !== order.id));
                          onDeleteOrder?.(order.id);
                        }
                      }}
                      className="p-1.5 rounded bg-red-100 text-red-600 hover:bg-red-200 transition-colors"
                      title="Supprimer" aria-label="Supprimer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        </div>

        {/* Vue carte désactivée — on garde le tableau défilable comme Liste des Colis */}
        <div className="hidden">
          {filtered.length === 0 && (
            <div className="text-center py-16 text-gray-400 flex flex-col items-center gap-2">
              <svg className="w-10 h-10 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-2.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" /></svg>
              <span className="text-sm">Aucune commande trouvée</span>
            </div>
          )}
          {paged.map((order) => (
            <div key={order.id} className="bg-white border border-gray-200 rounded-xl p-3 mb-2 mx-3 shadow-sm">
              {/* Top row: checkbox + order ID + status */}
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selected.includes(order.id)}
                    onChange={() => toggleSelect(order.id)}
                    className="w-4 h-4 rounded"
                  />
                  <span className="font-mono text-orange-600 font-bold text-xs bg-orange-50 px-2 py-0.5 rounded-full">{order.trackingNumber || order.id}</span>
                </div>
                <button onClick={() => setStatusDropdown({ order })} className="cursor-pointer hover:opacity-80 transition-opacity">
                  <StatusBadge status={order.status} reportDate={order.reportDate} relance={estRelance(order)} source={order.recipient?.source} />
                </button>
              </div>
              {/* Middle: client info */}
              <div className="flex items-start justify-between mb-2">
                <div>
                  <div className="font-bold text-gray-900 text-sm">{order.recipient?.name}</div>
                  <div className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                    <MapPin size={10} className="text-gray-400" />{order.recipient?.city}
                  </div>
                  <PhoneChip phone={order.recipient?.phone} whatsapp={telephoneWhatsApp(order)} allOrders={externalOrders} />
                </div>
                <div className="text-right shrink-0">
                  <span className="font-extrabold text-lg text-gray-900">
                    {Number(order.price || 0).toLocaleString('fr-MA', { minimumFractionDigits: 2 })}
                  </span>
                  <span className="text-xs font-semibold text-gray-500 ml-1">DH</span>
                  {order.product?.name && <div className="text-xs text-gray-400 mt-0.5 max-w-[120px] truncate text-right">{order.product.name}</div>}
                </div>
              </div>
              {/* Bottom: actions */}
              <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-gray-50">
                <label className="flex items-center gap-1.5 text-xs text-gray-500">
                  <Toggle
                    checked={!!order.validated}
                    loading={false}
                    onChange={() => validerCommande(order)}
                  />
                  Validé
                </label>
                <div className="flex items-center gap-2 ml-auto">
                  {isChicOrder(order) && !order.chicForwarded && (
                    <button
                      onClick={() => forwardToChic(order)}
                      disabled={chicSending === order.id}
                      className="px-2 py-1 text-xs bg-orange-100 text-orange-700 rounded hover:bg-orange-200 disabled:opacity-50 whitespace-nowrap"
                    >
                      {chicSending === order.id ? '...' : '📦 Chic'}
                    </button>
                  )}
                  {order.chicForwarded && (
                    <span className="px-2 py-1 text-xs bg-green-50 text-green-600 rounded">✅</span>
                  )}
                  <button
                    onClick={() => openEdit(order)}
                    className="p-2 rounded-lg bg-blue-100 text-blue-600 hover:bg-blue-200 transition-colors"
                    title="Modifier"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    onClick={() => setPhotosOrder(order)}
                    className="p-2 rounded-lg bg-green-100 text-green-700 hover:bg-green-200 transition-colors"
                    title="Envoyer les photos sur WhatsApp" aria-label="Photos WhatsApp"
                  >
                    <Images size={15} />
                  </button>
                  <button
                    onClick={() => setHistoryOrder(order)}
                    className="p-2 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors"
                    title="Historique"
                  >
                    <History size={15} />
                  </button>
                  {!estImportSheet(order) && (
                    <button
                      onClick={() => setStockOrder(order)}
                      className={`p-2 rounded-lg transition-colors ${order.recipient?.stockRemis ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-amber-100 text-amber-700 hover:bg-amber-200'}`}
                      title={order.recipient?.stockRemis ? `Déjà remis en stock le ${order.recipient.stockRemis.le}` : 'Remettre en stock'} aria-label="Remettre en stock"
                    >
                      <PackagePlus size={15} />
                    </button>
                  )}
                  <button
                    onClick={() => {
                      if (window.confirm(`Supprimer la commande ${order.id} ?`)) {
                        setOrders(prev => prev.filter(o => o.id !== order.id));
                        onDeleteOrder?.(order.id);
                      }
                    }}
                    className="p-2 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 transition-colors"
                    title="Supprimer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Pagination total={filtered.length} page={pgPage} perPage={pgPer} onPageChange={setPgPage} onPerPageChange={setPgPer} />

      {/* Bulk Action Bar */}
      {selected.length > 0 ? (
        <BulkActionBar
          selected={selected}
          orders={orders}
          setOrders={setOrders}
          setSelected={setSelected}
          onDeleteOrder={onDeleteOrder}
          currentUser={currentUser}
          filtered={filtered}
        />
      ) : (
        <div className="bg-white border-t border-gray-200 px-6 py-2 flex items-center justify-between text-xs text-gray-500">
          <span>{filtered.length} commande{filtered.length !== 1 ? 's' : ''} affichée{filtered.length !== 1 ? 's' : ''}</span>
          <span className="text-gray-400">Total tous onglets : {orders.length}</span>
        </div>
      )}

      {/* Edit Modal */}
      {modalOpen && editOrder && (
        <OrderModal
          order={editOrder}
          onClose={() => setModalOpen(false)}
          onSave={saveOrder}
        />
      )}

      {ozoneOpen && ozoneOrder && (
        <OzoneModal
          order={ozoneOrder}
          orders={externalOrders}
          onClose={() => setOzoneOpen(false)}
          onSuccess={handleOzoneSuccess}
        />
      )}

      {/* Status change modal */}
      {statusDropdown && (
        <StatusChangeModal
          order={statusDropdown.order}
          onClose={() => setStatusDropdown(null)}
          onSave={(orderId, newStatus, note, reportDate) => {
            const ts = now();
            setModifiedIds(prev => new Set([...prev, orderId]));
            // Stock manuel (/store/stock) : décrémenté uniquement à l'entrée dans "Confirmé".
            const orderAvant = orders.find(o => o.id === orderId);
            if (newStatus === 'confirme' && orderAvant?.status !== 'confirme') decrementerStockManuel(orderAvant);
            // Code VICT attribué UNIQUEMENT quand la commande est confirmée / part en
            // livraison (VICT_ON_STATUS) et qu'elle n'en a pas déjà un — ni dans
            // trackingNumber ni dans l'id. Généré AVANT setOrders pour garder l'updater pur.
            const target = orders.find(o => o.id === orderId);
            const alreadyVict = !!String(target?.trackingNumber || '').trim() || isVictCode(target?.id);
            const needsVict = VICT_ON_STATUS.has(newStatus) && !alreadyVict;
            const newVict = needsVict ? generateVictId(orders) : null;
            setOrders((prev) => prev.map((o) => {
              if (o.id !== orderId) return o;
              const prevNote = o.note || '';
              // Ne pas ré-ajouter une note déjà présente (évite « Note interne: X Note interne: X »).
              const line = note ? `Note interne: ${note}` : '';
              const addedNote = (line && !prevNote.includes(line)) ? `\n${line}` : '';
              return { ...o, status: newStatus, trackingNumber: newVict || o.trackingNumber, dateUpdated: ts, note: (prevNote + addedNote).trim(), reportDate: newStatus === 'reporter' ? (reportDate || o.reportDate) : null };
            }));
            setStatusDropdown(null);
            const changedOrder = orders.find(o => o.id === orderId);
            if (changedOrder) {
              const wa = buildWhatsappMessage({ ...changedOrder, status: newStatus }, newStatus);
              if (wa) setWhatsappPopup(wa);
            }
          }}
        />
      )}

      {photosOrder && <PhotosWhatsAppModal order={photosOrder} onClose={() => setPhotosOrder(null)} />}
      {stockOrder && (
        <RemettreStockModal order={stockOrder} setOrders={setOrders} onClose={() => setStockOrder(null)} />
      )}

      {/* History Modal */}
      {historyOrder && (
        <HistoryModal order={historyOrder} onClose={() => setHistoryOrder(null)} />
      )}

      {/* Customer History Modal */}
      {customerHistory && (
        <CustomerHistoryModal
          phone={customerHistory}
          orders={externalOrders.filter(o => o.recipient?.phone === customerHistory)}
          onClose={() => setCustomerHistory(null)}
        />
      )}

      {/* New Order Modal */}
      {newOrderOpen && (
        <NewOrderModal
          orders={orders}
          onClose={() => setNewOrderOpen(false)}
          onSave={(ordersList) => {
            // generateVictId() réutilise délibérément le numéro d'une commande
            // supprimée (le numéro est "libéré") — mais sans ceci, la liste
            // noire anti-réimport de setOrdersWithSync rejetait aussitôt cette
            // commande TOUTE NEUVE en la prenant pour une résurrection de
            // l'ancienne, avant même qu'elle n'atteigne Supabase. Voir le
            // commentaire de unreserveDeletedIds dans App.jsx.
            unreserveDeletedIds?.(ordersList.map(o => o.id));
            setOrders((prev) => [...ordersList, ...prev]);
            // Stock manuel (/store/stock) : une commande peut naître DÉJÀ
            // "Confirmé" (statut choisi dès la création, dans ce même
            // formulaire) — ce cas ne passe jamais par saveOrder/le menu de
            // statut, qui sont les seuls endroits qui décrémentaient
            // jusqu'ici. Sans ça, une commande créée directement en
            // "Confirmé" ne faisait jamais bouger le total.
            for (const o of ordersList) {
              if (o.status === 'confirme') decrementerStockManuel(o);
            }
            // Stock du SITE (boutique en ligne) : une commande saisie ici ne
            // passe pas par la boutique, qui ne savait donc pas que la taille
            // était vendue. On la retire tout de suite, comme le fait le site.
            retirerDuStockBoutique(ordersList).then(r => {
              if (r.retirees) addToast('success', `Stock du site : −${r.retirees} pièce(s)`);
              if (r.introuvables?.length) addToast('warning', 'Pas trouvé sur le site (stock du site inchangé)', r.introuvables.join(', '));
            }).catch(() => {});
            setNewOrderOpen(false);
            addToast('success', `${ordersList.length} commande(s) créée(s)`, ordersList[0]?.recipient.name);
            // Vérification DIFFÉRÉE : l'enregistrement réel vers Supabase (avec
            // sa renumérotation en cas de collision VIxxxxx) est asynchrone et
            // invisible ici — le toast "créée(s)" ci-dessus part avant même que
            // cette écriture ne termine. Sans ce contrôle, une commande qui
            // échoue à s'enregistrer (collision non résolue, RLS, réseau)
            // semblait créée puis disparaissait au rechargement suivant, sans
            // que personne ne le remarque avant qu'un client ne se plaigne.
            const idsACreer = ordersList.map(o => o.id);
            setTimeout(() => {
              supabase.from('orders').select('id').in('id', idsACreer).then(({ data, error }) => {
                if (error) return;
                const presents = new Set((data || []).map(r => r.id));
                const manquantes = ordersList.filter(o => !presents.has(o.id));
                if (manquantes.length) {
                  alert(
                    `⚠️ Attention : ${manquantes.length} commande(s) affichée(s) comme créée(s) n'ont PAS été enregistrées en base ` +
                    `(${manquantes.map(o => `${o.id} — ${o.recipient.name}`).join(', ')}). ` +
                    `Réessayez de les créer, et signalez ce message si ça se reproduit.`
                  );
                }
              });
            }, 6000);
          }}
        />
      )}

      {/* WhatsApp auto popup */}
      {whatsappPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" role="dialog" aria-modal="true" onKeyDown={e => { if (e.key === 'Escape') setWhatsappPopup(null); }} onClick={() => setWhatsappPopup(null)}>
          <div className="bg-white rounded-2xl shadow-2xl p-5 w-[95vw] max-w-md mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl">💬</span>
                <span className="font-bold text-green-800 text-sm">Envoyer WhatsApp</span>
              </div>
              <button onClick={() => setWhatsappPopup(null)} aria-label="Fermer" className="p-1 hover:bg-gray-100 rounded"><X size={15} className="text-gray-400" /></button>
            </div>
            <p className="text-xs text-gray-500 mb-2">Client: <span className="font-bold text-gray-800">{whatsappPopup.name}</span> — {whatsappPopup.orderId}</p>
            <textarea
              className="w-full border border-gray-200 rounded-lg p-3 text-sm text-right leading-relaxed resize-none focus:ring-2 focus:ring-green-200 focus:border-green-300"
              rows={7} dir="rtl"
              value={whatsappPopup.msg}
              onChange={e => setWhatsappPopup(p => ({ ...p, msg: e.target.value }))}
            />
            <div className="flex gap-2 mt-3">
              <button onClick={() => setWhatsappPopup(null)} className="flex-1 py-2.5 rounded-lg text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200">Ignorer</button>
              <button
                className="flex-1 py-2.5 rounded-lg text-sm font-bold text-white bg-green-500 hover:bg-green-600 flex items-center justify-center gap-2"
                onClick={() => {
                  const d = numeroWaMe(whatsappPopup.phone);
                  window.open(`https://wa.me/${d}?text=${encodeURIComponent(whatsappPopup.msg)}`, '_blank', 'noopener');
                  setWhatsappPopup(null);
                }}
              >📤 Envoyer</button>
            </div>
          </div>
        </div>
      )}

      <Toast toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </div>
  );
}

/* ─── Mini new-order form ─── */
