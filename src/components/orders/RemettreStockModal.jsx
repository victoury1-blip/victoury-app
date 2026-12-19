import React, { useEffect, useState } from 'react';
import { X, PackagePlus } from 'lucide-react';
import { lignesARetirer, chargerProduitsBoutique, remettreEnStockBoutique } from '../../lib/stockBoutique';
import { recordHistory } from '../../lib/orderHistory';
import { supabase } from '../../lib/supabase';
import { useToast } from '../Toast';

/* Remettre en stock les pièces d'une commande (annulée, en double, client
   qui retire un article…). Chaque ligne a sa quantité à remettre : par
   défaut toute la quantité commandée, modifiable (ex. 4 pièces → en remettre 2). */
export default function RemettreStockModal({ order, setOrders, onClose }) {
  const toast = useToast();
  const [produits, setProduits] = useState(null);
  const [lignes, setLignes] = useState([]);
  const [introuvables, setIntrouvables] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const deja = order?.recipient?.stockRemis;

  useEffect(() => {
    chargerProduitsBoutique().then(p => {
      setProduits(p);
      const r = lignesARetirer(order, p);
      const noms = new Map(p.map(x => [x.slug, x.name]));
      setLignes(r.aRetirer.map(l => ({ ...l, nom: noms.get(l.slug) || l.slug, max: l.qty, choisi: l.qty })));
      setIntrouvables(r.introuvables);
    }).catch(e => { toast.error('Stock du site illisible : ' + e.message); onClose(); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const total = lignes.reduce((n, l) => n + (Number(l.choisi) || 0), 0);

  async function valider() {
    if (!total) return;
    setEnvoi(true);
    const aRemettre = lignes.filter(l => Number(l.choisi) > 0).map(l => ({ slug: l.slug, size: l.size, qty: Number(l.choisi) }));
    const r = await remettreEnStockBoutique(aRemettre, produits);
    setEnvoi(false);
    if (r.remises) {
      const detail = lignes.filter(l => Number(l.choisi) > 0).map(l => `${l.nom} ${l.size} ×${l.choisi}`).join(', ');
      const quand = new Date().toLocaleString('fr-MA');
      setOrders(prev => prev.map(o => o.id === order.id
        ? { ...o, recipient: { ...o.recipient, stockRemis: { le: quand, pieces: (deja?.pieces || 0) + r.remises, detail } } }
        : o));
      const { data } = await supabase.auth.getSession();
      recordHistory(order.id, order.status, data?.session?.user?.email || 'inconnu', null, `Remis en stock : ${detail}`);
      toast.success(`${r.remises} pièce(s) remise(s) en stock`);
    }
    if (r.echecs.length) toast.error('Non remis : ' + r.echecs.join(', '));
    if (r.remises) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[90vh] overflow-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100">
          <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center"><PackagePlus size={18} /></div>
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-gray-800">Remettre en stock</h2>
            <p className="text-xs text-gray-400 truncate">{order.id} — {order.recipient?.name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400" aria-label="Fermer"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-3">
          {deja && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Déjà remis en stock le {deja.le} ({deja.pieces} pièce(s){deja.detail ? ` : ${deja.detail}` : ''}). Attention à ne pas compter deux fois.
            </p>
          )}
          {!produits && <div className="h-16 rounded-lg bg-gray-100 animate-pulse" />}
          {produits && lignes.map((l, i) => (
            <div key={i} className="flex items-center gap-3 rounded-xl border border-gray-200 px-3 py-2.5">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800 break-words">{l.nom}</p>
                <p className="text-xs text-gray-500">Taille {l.size || '—'} · commandé ×{l.max}</p>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => setLignes(ls => ls.map((x, j) => j === i ? { ...x, choisi: Math.max(0, x.choisi - 1) } : x))}
                  className="w-8 h-8 rounded-lg border border-gray-200 text-gray-600">−</button>
                <span className="w-8 text-center font-semibold tabular-nums">{l.choisi}</span>
                <button onClick={() => setLignes(ls => ls.map((x, j) => j === i ? { ...x, choisi: Math.min(x.max, x.choisi + 1) } : x))}
                  className="w-8 h-8 rounded-lg border border-gray-200 text-gray-600">+</button>
              </div>
            </div>
          ))}
          {produits && !lignes.length && (
            <p className="text-sm text-gray-500 text-center py-4">Aucun article de cette commande n'est trouvé dans le stock du site.</p>
          )}
          {introuvables.length > 0 && (
            <p className="text-xs text-gray-500">Introuvables dans le stock du site (à corriger à la main) : {introuvables.join(', ')}</p>
          )}
        </div>

        <div className="flex gap-2 px-5 pb-5">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm">Annuler</button>
          <button onClick={valider} disabled={!total || envoi}
            className="flex-1 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-semibold disabled:opacity-40">
            {envoi ? '…' : `Remettre ${total} pièce${total > 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}
