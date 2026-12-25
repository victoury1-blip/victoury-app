import React, { useEffect, useMemo, useState } from 'react';
import { X, Send, Link2, Search, Check, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { normNom } from '../../lib/stockBoutique';
import { telephoneWhatsApp, numeroWaMe } from '../../lib/telephoneWhatsApp';
import { useToast } from '../Toast';

const SITE = 'https://victoury-maroc.com';

/* Envoyer à la cliente les photos des produits, sans aller les chercher une à
   une dans la galerie : on coche, puis un seul bouton ouvre WhatsApp avec
   toutes les photos (partage natif du téléphone). Le lien du produit part,
   lui, directement dans la discussion de la cliente. */
export default function PhotosWhatsAppModal({ order, onClose }) {
  const toast = useToast();
  const [produits, setProduits] = useState(null);
  const [choisies, setChoisies] = useState(() => new Set());
  const [ajoutes, setAjoutes] = useState([]); // slugs ajoutés à la main
  const [recherche, setRecherche] = useState('');
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    supabase.from('shop_products')
      .select('id, slug, name, price, status, group_id, images:shop_product_images(url, position)')
      .eq('status', 'Actif')
      .then(({ data, error }) => {
        if (error) { toast.error('Photos indisponibles : ' + error.message); setProduits([]); return; }
        setProduits((data || []).map(p => ({ ...p, images: [...(p.images || [])].sort((a, b) => a.position - b.position).map(i => i.url) })));
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lignes = order?.products?.length ? order.products : (order?.product?.name ? [order.product] : []);
  const duCommande = useMemo(() => {
    if (!produits) return [];
    const noms = new Set(lignes.map(l => normNom(l?.name)));
    return produits.filter(p => noms.has(normNom(p.name)));
  }, [produits]); // eslint-disable-line react-hooks/exhaustive-deps

  // Autres couleurs du même modèle (même groupe sur la boutique).
  const memesModeles = useMemo(() => {
    if (!produits) return [];
    const groupes = new Set(duCommande.map(p => p.group_id).filter(Boolean));
    const deja = new Set(duCommande.map(p => p.slug));
    return produits.filter(p => p.group_id && groupes.has(p.group_id) && !deja.has(p.slug));
  }, [produits, duCommande]);

  const affiches = useMemo(() => {
    const vus = new Set();
    return [...duCommande, ...memesModeles, ...(produits || []).filter(p => ajoutes.includes(p.slug))]
      .filter(p => !vus.has(p.slug) && vus.add(p.slug));
  }, [duCommande, memesModeles, produits, ajoutes]);

  // Par défaut : la 1ʳᵉ photo de chaque produit de la commande.
  useEffect(() => {
    if (!duCommande.length) return;
    setChoisies(prev => (prev.size ? prev : new Set(duCommande.map(p => p.images[0]).filter(Boolean))));
  }, [duCommande]);

  const resultats = useMemo(() => {
    const q = normNom(recherche);
    if (!q || !produits) return [];
    return produits.filter(p => normNom(p.name).includes(q) && !affiches.some(a => a.slug === p.slug)).slice(0, 8);
  }, [recherche, produits, affiches]);

  const basculer = (url) => setChoisies(prev => { const n = new Set(prev); n.has(url) ? n.delete(url) : n.add(url); return n; });
  const prenom = String(order?.recipient?.name || '').split(' ')[0];
  const telWa = numeroWaMe(telephoneWhatsApp(order));
  const produitsChoisis = affiches.filter(p => p.images.some(u => choisies.has(u)));

  async function envoyerPhotos() {
    const urls = [...choisies];
    if (!urls.length) return;
    setEnvoi(true);
    try {
      const fichiers = await Promise.all(urls.map(async (u, i) => {
        const r = await fetch(u);
        const b = await r.blob();
        const ext = (b.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
        return new File([b], `victoury-${i + 1}.${ext}`, { type: b.type || 'image/jpeg' });
      }));
      const texte = `سلام ${prenom} 🌸 هاهوما التصاور ديال ${produitsChoisis.map(p => p.name).join(' و ')}`;
      if (navigator.canShare?.({ files: fichiers })) {
        await navigator.share({ files: fichiers, text: texte });
      } else {
        toast.error("Ce navigateur ne peut pas partager des photos : utilisez « Envoyer le lien », ou Chrome sur le téléphone.");
      }
    } catch (e) {
      if (e?.name !== 'AbortError') toast.error('Envoi impossible : ' + (e?.message || e));
    } finally { setEnvoi(false); }
  }

  function envoyerLien() {
    const liste = produitsChoisis.length ? produitsChoisis : duCommande;
    if (!liste.length) return;
    const msg = `سلام ${prenom} 🌸\n` + liste.map(p => `${p.name} : ${SITE}/product/${p.slug}/`).join('\n');
    window.open(`https://wa.me/${telWa}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-gray-800">Photos pour WhatsApp</h2>
            <p className="text-xs text-gray-400 truncate">{order?.recipient?.name} · {order?.recipient?.phone}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400" aria-label="Fermer"><X size={18} /></button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {!produits && <div className="grid grid-cols-3 gap-2">{[0, 1, 2].map(i => <div key={i} className="aspect-[3/4] rounded-lg bg-gray-100 animate-pulse" />)}</div>}
          {produits && !affiches.length && (
            <p className="text-sm text-gray-500">Aucun produit de la commande trouvé sur la boutique. Cherchez-le ci-dessous.</p>
          )}
          {affiches.map(p => (
            <div key={p.slug}>
              <p className="text-sm font-semibold text-gray-800 mb-1.5">
                {p.name}
                {!duCommande.some(d => d.slug === p.slug) && <span className="ml-1.5 text-[10px] font-medium text-gray-400">autre couleur</span>}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {p.images.map(u => {
                  const on = choisies.has(u);
                  return (
                    <button key={u} type="button" onClick={() => basculer(u)}
                      className={`relative aspect-[3/4] rounded-lg overflow-hidden border-2 transition ${on ? 'border-green-500' : 'border-transparent'}`}>
                      <img src={u} alt="" loading="lazy" className="w-full h-full object-cover" />
                      <span className={`absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center ${on ? 'bg-green-500 text-white' : 'bg-white/80 text-transparent border border-gray-300'}`}>
                        <Check size={14} />
                      </span>
                    </button>
                  );
                })}
                {!p.images.length && <p className="col-span-3 text-xs text-gray-400">Pas de photo.</p>}
              </div>
            </div>
          ))}

          <div>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input value={recherche} onChange={e => setRecherche(e.target.value)} placeholder="Ajouter un autre produit (ex : kaki)"
                className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm" />
            </div>
            {resultats.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {resultats.map(p => (
                  <button key={p.slug} onClick={() => { setAjoutes(a => [...a, p.slug]); setRecherche(''); }}
                    className="text-xs px-2.5 py-1.5 rounded-full border border-gray-200 bg-gray-50 hover:bg-gray-100">+ {p.name}</button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 p-4 border-t border-gray-100">
          <button onClick={envoyerLien} disabled={!affiches.length}
            className="flex items-center justify-center gap-1.5 py-3 rounded-xl border border-green-600 text-green-700 text-sm font-semibold disabled:opacity-40">
            <Link2 size={16} /> Envoyer le lien
          </button>
          <button onClick={envoyerPhotos} disabled={!choisies.size || envoi}
            className="flex items-center justify-center gap-1.5 py-3 rounded-xl bg-green-600 text-white text-sm font-semibold disabled:opacity-40">
            {envoi ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Photos ({choisies.size})
          </button>
        </div>
      </div>
    </div>
  );
}
