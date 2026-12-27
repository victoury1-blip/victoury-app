import React, { useMemo, useRef, useState } from 'react';
import { Phone, MapPin, Search, PackageCheck } from 'lucide-react';
import { usePermissions } from '../lib/permissions';
import { aRamasser } from '../lib/espaceLivreur';
import useSearchShortcut from '../hooks/useSearchShortcut';

const fmt = (n) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });

/* Espace livreur : les colis prêts (« En attente ramassage ») qui lui sont
   attribués, avec téléphone, adresse, produits et montant à encaisser. */
export default function LivreurRamassagePage({ orders, isLoading }) {
  const { livreurLie } = usePermissions();
  const [q, setQ] = useState('');
  const searchRef = useRef(null);
  useSearchShortcut(searchRef);

  const liste = useMemo(() => {
    const t = q.trim().toLowerCase();
    return aRamasser(orders, livreurLie).filter(o => !t || [o.id, o.trackingNumber, o.recipient?.name, o.recipient?.phone, o.recipient?.city, o.recipient?.address]
      .some(v => String(v || '').toLowerCase().includes(t)));
  }, [orders, livreurLie, q]);
  const total = liste.reduce((s, o) => s + (Number(o.price) || 0), 0);

  return (
    <div className="p-4 sm:p-6 max-w-3xl mx-auto page-enter">
      <div className="pl-12 lg:pl-0 mb-4">
        <h1 className="text-xl font-bold text-gray-800">À ramasser</h1>
        <p className="text-sm text-gray-500">{livreurLie} · {liste.length} colis · {fmt(total)} DH à encaisser</p>
      </div>
      <div className="relative mb-4">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input ref={searchRef} value={q} onChange={e => setQ(e.target.value)} placeholder="Rechercher... (/)"
          className="w-full pl-9 pr-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white" />
      </div>

      {isLoading ? (
        <div className="space-y-3">{[0, 1, 2].map(i => <div key={i} className="h-28 rounded-xl bg-gray-100 animate-pulse" />)}</div>
      ) : liste.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <PackageCheck size={36} className="mx-auto mb-2" />
          <p className="text-sm">Aucun colis à ramasser pour l'instant.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {liste.map(o => {
            const prods = o.products?.length ? o.products : (o.product?.name ? [o.product] : []);
            return (
              <div key={o.id} className="bg-white border border-gray-200 rounded-xl shadow-sm p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-gray-500">{o.trackingNumber || o.id}</p>
                    <p className="font-semibold text-gray-900 mt-0.5">{o.recipient?.name || '—'}</p>
                  </div>
                  <p className="shrink-0 text-lg font-bold text-green-700">{fmt(o.price)} DH</p>
                </div>
                {o.recipient?.phone && (
                  <a href={`tel:${o.recipient.phone}`} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700">
                    <Phone size={14} /> {o.recipient.phone}
                  </a>
                )}
                <p className="mt-1 flex items-start gap-1.5 text-sm text-gray-600">
                  <MapPin size={14} className="mt-0.5 shrink-0" />
                  <span>{[o.recipient?.city, o.recipient?.address].filter(Boolean).join(' · ') || '—'}</span>
                </p>
                {prods.length > 0 && (
                  <p className="mt-2 text-xs text-gray-700 bg-gray-50 rounded-lg px-2.5 py-1.5">
                    {prods.map(p => `${p.name}${p.size ? ` (${p.size})` : ''}${p.qty > 1 ? ` ×${p.qty}` : ''}`).join(' · ')}
                  </p>
                )}
                {o.note && <p className="mt-1.5 text-xs text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap">{String(o.note).replace('Note interne: ', '')}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
