/* Motif d'un retour / refus / échange, noté sur la commande
 * (recipient.motif) pour savoir CE QUI ne va pas — surtout les tailles. */

export const MOTIFS = [
  { id: 'taille_petite', label: 'Taille trop petite', taille: true },
  { id: 'taille_grande', label: 'Taille trop grande', taille: true },
  { id: 'trop_long', label: 'Trop long', taille: true },
  { id: 'trop_court', label: 'Trop court', taille: true },
  { id: 'couleur', label: 'Couleur différente' },
  { id: 'qualite', label: 'Qualité / tissu' },
  { id: 'avis', label: 'A changé d’avis' },
  { id: 'absente', label: 'Injoignable / absente' },
  { id: 'autre', label: 'Autre' },
];

export const STATUTS_AVEC_MOTIF = new Set(['refuse', 'annule', 'change', 'echange_recu', 'retour_recu', 'pret_retour', 'pas_rep_lv']);

const PAR_ID = new Map(MOTIFS.map(m => [m.id, m]));
export const libelleMotif = (id) => PAR_ID.get(id)?.label || '';

/** Comptage par motif + détail produit/taille pour les motifs de taille. */
export function statsMotifs(orders) {
  const parMotif = new Map();
  const parProduitTaille = new Map();
  let total = 0;
  for (const o of orders || []) {
    const id = o?.recipient?.motif;
    if (!id || !PAR_ID.has(id)) continue;
    total++;
    parMotif.set(id, (parMotif.get(id) || 0) + 1);
    if (PAR_ID.get(id).taille) {
      const lignes = (o.products?.length ? o.products : [o.product]).filter(p => p?.name);
      for (const p of lignes) {
        const k = `${p.name} · ${p.size || '?'} · ${libelleMotif(id)}`;
        parProduitTaille.set(k, (parProduitTaille.get(k) || 0) + 1);
      }
    }
  }
  return {
    total,
    motifs: [...parMotif.entries()].sort((a, b) => b[1] - a[1])
      .map(([id, nb]) => ({ id, label: libelleMotif(id), nb, pct: total ? Math.round((nb / total) * 100) : 0 })),
    tailles: [...parProduitTaille.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, nb]) => ({ cle: k, nb })),
  };
}
