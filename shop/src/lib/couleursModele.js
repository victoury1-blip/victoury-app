/* Pastilles de couleur sans groupe relié : les produits d'une même
 * collection qui sont le même modèle en une autre couleur.
 * Même modèle = noms qui partagent au moins leurs 2 premiers mots, la fin
 * (la couleur) faisant au plus 2 mots de chaque côté :
 * « Ensemble Sport bourdeaux » ↔ « Ensemble Sport gris polaire » ✓,
 * « Ensemble Hijab Sport Beige » ↔ « Ensemble Sport Noir » ✗.
 * La couleur écrite dans le nom peut différer du champ couleur
 * (« bourdeaux » / « Bordeaux ») : on ne s'appuie donc pas dessus. */

const mots = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim().split(' ').filter(Boolean);

export function memeModele(a, b) {
  const x = mots(a?.name), y = mots(b?.name);
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n]) n++;
  if (n < 2) return false;
  const restes = [x.length - n, y.length - n];
  return restes.every(r => r <= 2) && restes.some(r => r > 0);
}

/** Produit courant + autres couleurs du même modèle (avec un code couleur). */
export function couleursMemeModele(produit, liste) {
  if (!produit) return [];
  const autres = (liste || []).filter(p => p && p.slug !== produit.slug && p.color_hex && memeModele(produit, p));
  return autres.length ? [produit, ...autres] : [];
}
