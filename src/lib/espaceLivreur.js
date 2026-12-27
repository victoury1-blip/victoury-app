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
