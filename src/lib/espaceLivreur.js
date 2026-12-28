/* Espace livreur : un compte modérateur lié à un livreur (champ `livreur` du
 * modérateur) ne voit que SES commandes — celles dont le livreur choisi
 * (recipient.delivery) porte son nom — et ses factures. */
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export const memeLivreur = (a, b) => !!norm(a) && norm(a) === norm(b);

export const commandesDuLivreur = (orders, nom) =>
  (orders || []).filter(o => memeLivreur(o?.recipient?.delivery, nom));

/** Colis prêts, que le livreur doit venir ramasser. */
export const aRamasser = (orders, nom) =>
  commandesDuLivreur(orders, nom).filter(o => o.status === 'att_ramassage');

const fmt = (n) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });

/** Message WhatsApp du livreur à la cliente avant la livraison. */
export function messageLivreur(o) {
  const prods = o.products?.length ? o.products : (o.product?.name ? [o.product] : []);
  const lignes = prods.map((p, i) => `${i ? 'و ' : ''}🛍️ ${p.name}${p.size ? ` (${p.size})` : ''}${p.qty > 1 ? ` ×${p.qty}` : ''}`);
  return [
    `سلام ${o.recipient?.name || ''} 👋🌸`,
    'معاك LIVREUR ديال VICTOURY 🚚',
    'كنتواصل معاك باش نجيب ليك الكوموند ديالك 📦',
    '',
    ...lignes,
    `💰 الثمن — ${fmt(o.price)} درهم`,
    '',
    'خلي ليا عفاك Localisation ديالك 📍، وأشمن وقت نجيب ليك الكوموند ⏰🙏',
  ].join('\n');
}

