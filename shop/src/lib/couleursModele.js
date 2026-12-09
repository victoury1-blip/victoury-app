/* Pastilles de couleur sans groupe relié : les produits d'une même
 * collection dont le nom, sans la couleur, est le même modèle
 * (« Ensemble Sport Noir » / « Ensemble Sport Rose » → « ensemble sport »). */

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

export function nomModele(p) {
  const nom = norm(p?.name);
  const couleur = norm(p?.color_name);
  if (!nom) return '';
  if (couleur && nom.endsWith(couleur)) return nom.slice(0, -couleur.length).trim();
  if (couleur && nom.includes(couleur)) return nom.replace(couleur, ' ').replace(/\s+/g, ' ').trim();
  return '';
}

/** Produit courant + autres couleurs du même modèle (avec un code couleur). */
export function couleursMemeModele(produit, liste) {
  const modele = nomModele(produit);
  if (!modele || !produit?.color_hex) return [];
  const autres = (liste || []).filter(p => p && p.slug !== produit.slug && p.color_hex && nomModele(p) === modele);
  return autres.length ? [produit, ...autres] : [];
}
