import React, { useMemo, useRef, useState } from 'react';
import { Phone, MapPin, Search, PackageCheck, Undo2, Truck, Wallet, X, MessageCircle } from 'lucide-react';
import { telephoneWhatsApp, numeroWaMe } from '../lib/telephoneWhatsApp';
import { usePermissions } from '../lib/permissions';
import { aRamasser } from '../lib/espaceLivreur';
import { supabase } from '../lib/supabase';
import { now } from '../lib/dateUtils';
import { recordHistory } from '../lib/orderHistory';
import { useToast } from './Toast';
import useSearchShortcut from '../hooks/useSearchShortcut';

const fmt = (n) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
// Livreurs à qui un colis hors secteur peut être rendu (noms exacts de la liste des livreurs).
export const AUTRES_LIVREURS = ['Ozon Express', 'KARIM'];

/* Espace livreur : les colis prêts (« En attente ramassage ») qui lui sont
   attribués. Un colis hors de son secteur peut être rendu : il repart en
   « Confirmé » chez l'administration, avec le livreur choisi et une note. */
/** Message WhatsApp du livreur à la cliente avant la livraison. */
export function messageLivreur(o) {
  const prods = o.products?.length ? o.products : (o.product?.name ? [o.product] : []);
  const articles = prods.map(p => `${p.name}${p.size ? ` (${p.size})` : ''}${p.qty > 1 ? ` ×${p.qty}` : ''}`).join(' و ');
  return `سلام ${o.recipient?.name || ''}\n`
    + `معاك الليفرور ديال فيكتوري، كنتواصل معاك باش نجيب ليك الكوموند ديالك\n`
    + `${articles}${articles ? ' — ' : ''}${fmt(o.price)} درهم\n`
    + `خلي ليا عفاك اللوكاسيون ديالك، وأشمن وقت نجيب ليك الكوموند 🙏`;
}

export default function LivreurRamassagePage({ orders, setOrders, isLoading }) {
  const { livreurLie, currentModerator } = usePermissions();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [rendre, setRendre] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const searchRef = useRef(null);
  useSearchShortcut(searchRef);

  const tous = useMemo(() => aRamasser(orders, livreurLie), [orders, livreurLie]);
  const liste = useMemo(() => {
    const t = q.trim().toLowerCase();
    return tous.filter(o => !t || [o.id, o.trackingNumber, o.recipient?.name, o.recipient?.phone, o.recipient?.city, o.recipient?.address]
      .some(v => String(v || '').toLowerCase().includes(t)));
  }, [tous, q]);
  const total = tous.reduce((s, o) => s + (Number(o.price) || 0), 0);
  const prenom = String(currentModerator?.name || livreurLie || '').split(' ')[0];

  async function rendreA(o, autre) {
    setEnvoi(true);
    const ts = now();
    const note = [o.note, `↪ Renvoyé par ${livreurLie} (hors secteur) → ${autre} — ${ts}`].filter(Boolean).join('\n');
    // Historique AVANT : ensuite la commande n'est plus à lui et il ne la voit plus.
    recordHistory(o.id, 'confirme', livreurLie, o.status, `Hors secteur : ${livreurLie} → ${autre}`);
    const { error } = await supabase.from('orders').update({
      recipient: { ...(o.recipient || {}), delivery: autre }, status: 'confirme', validated: false, note, date_updated: ts,
    }).eq('id', o.id);
    setEnvoi(false);
    if (error) { toast.error('Non envoyé : ' + error.message); return; }
    setOrders?.(prev => prev.map(x => x.id === o.id ? { ...x, recipient: { ...(x.recipient || {}), delivery: autre }, status: 'confirme', validated: false, note, dateUpdated: ts } : x));
    setRendre(null);
    toast.success(`Colis rendu → ${autre}`);
  }

  return (
    <div className="min-h-full bg-gradient-to-b from-slate-50 to-white page-enter">
      {/* En-tête */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-900 text-white px-4 sm:px-6 pt-5 pb-16 rounded-b-3xl">
        <div className="max-w-3xl mx-auto pl-12 lg:pl-0">
          <p className="text-emerald-300 text-xs font-semibold tracking-widest uppercase">Espace livreur</p>
          <h1 className="text-2xl font-bold mt-1">Salam {prenom} 👋</h1>
          <p className="text-slate-300 text-sm mt-0.5">Voici tes colis à ramasser</p>
        </div>
      </div>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 -mt-11">
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white rounded-2xl shadow-md p-4 flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center"><Truck size={20} /></span>
            <div><p className="text-2xl font-bold text-gray-900 leading-none">{tous.length}</p><p className="text-xs text-gray-500 mt-1">colis</p></div>
          </div>
          <div className="bg-white rounded-2xl shadow-md p-4 flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center"><Wallet size={20} /></span>
            <div className="min-w-0"><p className="text-xl font-bold text-gray-900 leading-none truncate">{fmt(total)}</p><p className="text-xs text-gray-500 mt-1">DH à encaisser</p></div>
          </div>
        </div>

        <div className="relative my-4">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input ref={searchRef} value={q} onChange={e => setQ(e.target.value)} placeholder="Rechercher... (/)"
            className="w-full pl-10 pr-3 py-3 border border-gray-200 rounded-2xl text-sm bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-300" />
        </div>

        {isLoading ? (
          <div className="space-y-3">{[0, 1, 2].map(i => <div key={i} className="h-32 rounded-2xl bg-gray-100 animate-pulse" />)}</div>
        ) : liste.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <PackageCheck size={40} className="mx-auto mb-2 text-emerald-400" />
            <p className="text-sm">Aucun colis à ramasser pour l'instant 🎉</p>
          </div>
        ) : (
          <div className="space-y-3 pb-10">
            {liste.map(o => {
              const prods = o.products?.length ? o.products : (o.product?.name ? [o.product] : []);
              return (
                <div key={o.id} className="bg-white border border-gray-100 rounded-2xl shadow-sm p-4 border-l-4 border-l-emerald-500">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] font-bold text-gray-400">{o.trackingNumber || o.id}</p>
                      <p className="font-semibold text-gray-900 text-base">{o.recipient?.name || '—'}</p>
                    </div>
                    <p className="shrink-0 text-lg font-extrabold text-emerald-700">{fmt(o.price)} <span className="text-xs font-semibold">DH</span></p>
                  </div>
                  <p className="mt-1.5 flex items-start gap-1.5 text-sm text-gray-600">
                    <MapPin size={14} className="mt-0.5 shrink-0 text-gray-400" />
                    <span>{[o.recipient?.city, o.recipient?.address].filter(Boolean).join(' · ') || '—'}</span>
                  </p>
                  {prods.length > 0 && (
                    <p className="mt-2 text-xs text-gray-700 bg-gray-50 rounded-lg px-2.5 py-1.5">
                      {prods.map(p => `${p.name}${p.size ? ` (${p.size})` : ''}${p.qty > 1 ? ` ×${p.qty}` : ''}`).join(' · ')}
                    </p>
                  )}
                  {o.note && <p className="mt-1.5 text-xs text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap">{String(o.note).replace('Note interne: ', '')}</p>}
                  <div className="grid grid-cols-2 gap-2 mt-3">
                    {o.recipient?.phone ? (
                      <a href={`tel:${o.recipient.phone}`} className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold">
                        <Phone size={15} /> Appeler
                      </a>
                    ) : <span />}
                    {(o.recipient?.whatsapp || o.recipient?.phone) ? (
                      <a href={`https://wa.me/${numeroWaMe(telephoneWhatsApp(o))}?text=${encodeURIComponent(messageLivreur(o))}`}
                        target="_blank" rel="noreferrer"
                        className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#25D366] text-white text-sm font-semibold">
                        <MessageCircle size={15} /> WhatsApp
                      </a>
                    ) : <span />}
                  </div>
                  <button onClick={() => setRendre(o)} className="mt-2 w-full flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-gray-500 hover:text-gray-700">
                    <Undo2 size={13} /> Hors secteur
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {rendre && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={() => !envoi && setRendre(null)}>
          <div className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-gray-900">Colis hors secteur</h2>
                <p className="text-sm text-gray-500 mt-0.5">{rendre.recipient?.name} · {rendre.recipient?.city}</p>
              </div>
              <button onClick={() => setRendre(null)} className="p-1 text-gray-400" aria-label="Fermer"><X size={18} /></button>
            </div>
            <p className="text-sm text-gray-600 mt-3">Le colis retourne à l'administration (« Confirmé ») avec le livreur choisi :</p>
            <div className="grid gap-2 mt-3">
              {AUTRES_LIVREURS.map(l => (
                <button key={l} disabled={envoi} onClick={() => rendreA(rendre, l)}
                  className="py-3 rounded-xl border border-gray-200 font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50">
                  ↪ {l}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
