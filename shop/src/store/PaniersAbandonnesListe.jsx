import React, { useEffect, useState } from 'react';
import { FUSEAU } from '../lib/fuseau';
import { MessageCircle, Trash2, Send } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { fmtPrix } from '../lib/pricing';
import { chargerPaniersActifs, cleTel, envoyerPanierAConfirmer, sourcePanier } from '../lib/paniersAbandonnes';

const COULEUR_SOURCE = {
  Facebook: 'bg-blue-50 text-blue-700', Instagram: 'bg-pink-50 text-pink-700', TikTok: 'bg-gray-900 text-white',
  Google: 'bg-amber-50 text-amber-700', WhatsApp: 'bg-green-50 text-green-700', Direct: 'bg-gray-100 text-gray-600',
};
import { construireCommande } from '../lib/commande';

/* Un client qui a tapé son téléphone à la caisse (Commander.jsx, onBlur) mais
   n'a jamais validé — capturé côté client dans shop_paniers_abandonnes, à
   relancer ici sur WhatsApp. Écriture gratuite (lien wa.me, pas d'API
   payante) : on ouvre juste le chat avec un message prêt, l'admin l'envoie
   lui-même d'un clic. */

function numeroWhatsApp(tel) {
  const chiffres = (s) => (s || '').replace(/\D/g, '');
  let d = chiffres(tel);
  if (d.startsWith('212')) return d;
  if (d.startsWith('0')) return '212' + d.slice(1);
  if (d.length === 9) return '212' + d;
  return d;
}

function messageRelance(p) {
  const premier = p.lignes?.[0]?.name;
  const article = premier ? `"${premier}"${p.lignes.length > 1 ? ` (+${p.lignes.length - 1})` : ''}` : 'المنتوج ديالك';
  return `السلام عليكم${p.nom ? ' ' + p.nom : ''} 👋 خليتي ${article} عند Victoury. مازال عجباك؟ نقدر نعاونك تكملي الطلبية 🙂`;
}

export default function PaniersAbandonnesListe() {
  const [visibles, setVisibles] = useState(null);

  useEffect(() => { chargerPaniersActifs().then(setVisibles).catch(() => setVisibles([])); }, []);

  /* Retire TOUTES les lignes de ce téléphone (une par info ajoutée par le
     client), sinon la précédente réapparaissait à la place. */
  async function supprimer(id) {
    const p = (visibles || []).find(x => x.id === id);
    setVisibles(list => list.filter(x => x.id !== id));
    if (!p) return;
    const { data } = await supabase.from('shop_paniers_abandonnes').select('id, telephone');
    const ids = (data || []).filter(x => cleTel(x.telephone) === cleTel(p.telephone)).map(x => x.id);
    await supabase.from('shop_paniers_abandonnes').delete().in('id', ids.length ? ids : [id]);
  }

  const [envoi, setEnvoi] = useState({}); // { [id]: 'en cours' | 'ok' | message d'erreur }
  async function versAConfirmer(p) {
    if (!confirm(`Créer la commande de ${p.nom || 'ce client'} (${p.telephone}) dans « À Confirmer » de l'application ?`)) return;
    setEnvoi(e => ({ ...e, [p.id]: 'en cours' }));
    const r = await envoyerPanierAConfirmer(p, { construireCommande });
    setEnvoi(e => ({ ...e, [p.id]: r.ok ? 'ok' : (r.error || 'Échec') }));
    if (r.ok) setTimeout(() => setVisibles(list => list.filter(x => x.id !== p.id)), 1500);
  }

  // Marque le panier "déjà relancé" dès le clic sur WhatsApp — sans bloquer
  // l'ouverture du lien (fire-and-forget), pour se souvenir de qui a déjà
  // été contacté d'un coup d'œil plutôt qu'à la mémoire.
  function marquerEnvoye(id) {
    setVisibles(list => list.map(p => (p.id === id ? { ...p, envoye: true } : p)));
    supabase.from('shop_paniers_abandonnes').update({ envoye: true }).eq('id', id).then(() => {});
  }

  if (!visibles) return <p className="text-sm text-gray-400">Chargement…</p>;

  return (
    <div>
      <h1 className="text-lg font-medium">Paniers abandonnés <span className="text-gray-400 font-normal">({visibles.length})</span></h1>
      <p className="mt-1 text-sm text-gray-500">
        Un client a saisi son téléphone à la caisse sans finaliser sa commande — relancez-le sur WhatsApp d'un clic.
        Déjà commandé depuis : masqué automatiquement.
      </p>

      {visibles.length === 0 ? (
        <p className="mt-8 text-sm text-gray-400">Aucun panier abandonné pour l'instant.</p>
      ) : (
        <div className="mt-5 bg-white border border-gray-200 rounded-xl divide-y divide-gray-50">
          {visibles.map(p => (
            <div key={p.id} className="flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-3 p-4">
              <div className="basis-full sm:basis-auto flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800">
                  {p.nom || 'Client'} · {p.telephone}
                  {sourcePanier(p) && (
                    <span className={`ml-2 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold align-middle ${COULEUR_SOURCE[sourcePanier(p)] || 'bg-gray-100 text-gray-600'}`}>
                      {sourcePanier(p)}
                    </span>
                  )}
                  {p.envoye && (
                    <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-green-50 text-green-600 text-[10px] font-semibold align-middle">
                      ✓ Envoyé
                    </span>
                  )}
                </p>
                <p className="text-xs text-gray-500 mt-0.5 break-words">
                  {(p.lignes || []).map(l => `${l.name}${l.size ? ` (${l.size})` : ''} ×${l.qty}`).join(', ')}
                </p>
                {(p.ville || p.adresse) && (
                  <p className="text-xs text-gray-500 mt-0.5 truncate">
                    📍 {[p.ville, p.adresse].filter(Boolean).join(' · ')}
                  </p>
                )}
                {p.refus && (
                  <p className="mt-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-100 rounded px-2 py-1">
                    ⚠️ A cliqué « Confirmer » mais le site a refusé : {p.refus}
                  </p>
                )}
                <p className="text-xs text-gray-400 mt-0.5">
                  {fmtPrix(p.total)} · {new Date(p.created_at).toLocaleString('fr-FR', { timeZone: FUSEAU, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
              <a href={`https://wa.me/${numeroWhatsApp(p.telephone)}?text=${encodeURIComponent(messageRelance(p))}`}
                target="_blank" rel="noreferrer" onClick={() => marquerEnvoye(p.id)}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg shrink-0 ${
                  p.envoye ? 'bg-gray-100 text-gray-500 hover:bg-gray-200' : 'bg-green-600 text-white hover:bg-green-700'
                }`}>
                <MessageCircle size={14} /> WhatsApp
              </a>
              {envoi[p.id] === 'ok' ? (
                <span className="px-3 py-2 text-xs rounded-lg bg-blue-50 text-blue-700 font-semibold shrink-0">✓ Dans À Confirmer</span>
              ) : (
                <button onClick={() => versAConfirmer(p)} disabled={envoi[p.id] === 'en cours'}
                  title={envoi[p.id] && envoi[p.id] !== 'en cours' ? `Erreur : ${envoi[p.id]}` : 'Créer la commande dans « À Confirmer » (après accord de la cliente)'}
                  className={`flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg shrink-0 text-white disabled:opacity-50 ${envoi[p.id] && envoi[p.id] !== 'en cours' ? 'bg-red-600' : 'bg-blue-600 hover:bg-blue-700'}`}>
                  <Send size={14} /> {envoi[p.id] === 'en cours' ? 'Envoi…' : envoi[p.id] ? 'Réessayer' : 'À Confirmer'}
                </button>
              )}
              <button onClick={() => supprimer(p.id)} title="Retirer de la liste"
                className="p-2 text-gray-300 hover:text-red-500 shrink-0"><Trash2 size={14} /></button>
              {envoi[p.id] && envoi[p.id] !== 'en cours' && envoi[p.id] !== 'ok' && (
                <p className="basis-full text-[11px] text-red-600 mt-1">Erreur : {envoi[p.id]}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
