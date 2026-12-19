/* Une commande saisie à la main dans l'application (bouton « Nouveau » :
 * WhatsApp, Instagram, téléphone…) retire ses pièces du stock de la
 * boutique en ligne, comme une commande passée sur le site — sinon le site
 * continuait d'afficher en stock une taille déjà vendue.
 *
 * Le produit du site est retrouvé par son NOM (« Ensemble Sport Noir »,
 * « Ensemble Sporte Rose » = « Ensemble Sport Rose ») et sa taille. */
import { supabase } from './supabase';

export const normNom = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\bsporte\b/g, 'sport').replace(/\s*[-–]\s*(xxs|xs|s|m|l|xl|xxl|2xl|3xl|4xl|5xl)\s*$/i, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

/** Lignes { slug, size, qty } à retirer, et les articles introuvables sur le site. */
export function lignesARetirer(order, produitsBoutique) {
  const parNom = new Map((produitsBoutique || []).map(p => [normNom(p.name), p]));
  const l = Array.isArray(order?.products) && order.products.length ? order.products : (order?.product?.name ? [order.product] : []);
  const aRetirer = [], introuvables = [];
  for (const art of l) {
    const p = parNom.get(normNom(art?.name));
    const taille = String(art?.size || '').trim().toUpperCase();
    const t = p?.sizes?.find(x => String(x.size).trim().toUpperCase() === taille);
    if (!p || (taille && !t)) { introuvables.push(`${art?.name || '?'}${taille ? ` (${taille})` : ''}`); continue; }
    aRetirer.push({ slug: p.slug, size: t ? t.size : '', qty: Number(art?.qty) || 1 });
  }
  return { aRetirer, introuvables };
}

/* Même fonction que la boutique (shop_decrement_stock), appelée avec la
   session de l'utilisateur connecté : elle n'est plus ouverte au public
   (anon), qui pouvait vider ou gonfler le stock (voir sql/securite_2026_12.sql). */

/** Retire du stock du site les pièces d'une ou plusieurs commandes manuelles. */
export async function retirerDuStockBoutique(orders) {
  const liste = (orders || []).filter(o => o && !String(o.id || '').startsWith('VS-')); // les commandes du site l'ont déjà fait
  if (!liste.length) return { retirees: 0, introuvables: [] };
  const { data: produits, error } = await supabase.from('shop_products').select('slug, name, sizes:shop_product_sizes(size, stock)');
  if (error) return { retirees: 0, introuvables: [], erreur: error.message };
  let retirees = 0; const introuvables = [];
  for (const o of liste) {
    const r = lignesARetirer(o, produits);
    introuvables.push(...r.introuvables);
    for (const l of r.aRetirer) {
      const { error: e } = await supabase.rpc('shop_decrement_stock', { p_slug: l.slug, p_size: l.size, p_qty: l.qty });
      if (!e) retirees += l.qty;
    }
  }
  return { retirees, introuvables };
}

/* Remet en stock du site les pièces d'une commande annulée, en double, ou
 * dont on retire des articles. L'admin choisit quelles lignes (et combien)
 * remettre. Écriture directe (compte connecté), +qté sur la taille. */
export async function chargerProduitsBoutique() {
  const { data, error } = await supabase.from('shop_products').select('slug, name, sizes:shop_product_sizes(id, size, stock)');
  if (error) throw new Error(error.message);
  return data || [];
}

/** lignes : [{ slug, size, qty }] — renvoie le nombre de pièces remises et les échecs. */
export async function remettreEnStockBoutique(lignes, produits) {
  const parSlug = new Map((produits || []).map(p => [p.slug, p]));
  let remises = 0; const echecs = [];
  for (const l of lignes || []) {
    const qty = Math.max(0, Math.min(100, Number(l.qty) || 0));
    if (!qty) continue;
    const p = parSlug.get(l.slug);
    const t = p?.sizes?.find(x => String(x.size) === String(l.size));
    if (!t) { echecs.push(`${p?.name || l.slug} ${l.size}`); continue; }
    // Relu juste avant d'écrire : une vente entre-temps ne doit pas être écrasée.
    const { data: cur, error: e1 } = await supabase.from('shop_product_sizes').select('stock').eq('id', t.id).maybeSingle();
    if (e1 || !cur) { echecs.push(`${p.name} ${l.size}`); continue; }
    const { error: e2 } = await supabase.from('shop_product_sizes').update({ stock: (cur.stock || 0) + qty }).eq('id', t.id);
    if (e2) echecs.push(`${p.name} ${l.size}`); else remises += qty;
  }
  return { remises, echecs };
}
