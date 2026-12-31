/* Associe une ligne de commande (« Ensemble Sport bourdeaux (XL) ») à un
 * produit du stock, pour retrouver son prix d'achat (Rapport de Profit).
 *
 * L'ancienne règle prenait le PREMIER produit du stock qui avait 2 mots en
 * commun : « ensemble » + « sport » suffisaient, donc toutes les couleurs
 * tombaient sur le même produit (ex. Bordeaux associé à « Rose Byby »).
 * Ici la COULEUR doit correspondre, et le modèle (Hijab ou pas) aussi.
 */

type ProduitStock = { name?: string | null };

const SYNONYMES: Record<string, string> = {
  bourdeaux: 'bordeaux', bordeau: 'bordeaux', bourdeau: 'bordeaux', bordo: 'bordeaux',
  burgundy: 'bordeaux', bourgandy: 'bordeaux', bourgundy: 'bordeaux', bordeaux: 'bordeaux',
  byby: 'baby', bebe: 'baby', bb: 'baby',
  khaki: 'kaki', marin: 'marine', noire: 'noir', blanche: 'blanc', grise: 'gris',
  bleue: 'bleu', verte: 'vert', sporte: 'sport', toupe: 'taupe',
};

const COULEURS = new Set([
  'noir', 'blanc', 'gris', 'beige', 'kaki', 'marron', 'camel', 'bleu', 'ciel', 'marine',
  'vert', 'sauge', 'olive', 'rose', 'rouge', 'bordeaux', 'jaune', 'orange', 'violet', 'mauve',
  'lila', 'taupe', 'ecru', 'nude', 'moutarde', 'turquoise', 'corail', 'sable', 'chocolat',
  'anthracite', 'baby', 'fuchsia', 'lavande', 'brique', 'menthe',
]);

export function motsProduit(nom: string | null | undefined): string[] {
  return String(nom || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ') // taille entre parenthèses : (XL)
    .split(/[^a-z0-9]+/)
    .map(m => SYNONYMES[m] || m)
    .filter(m => m.length > 2);
}

const inclus = (a: Set<string>, b: Set<string>) => [...a].every(x => b.has(x));

export function trouverProduitStock<T extends ProduitStock>(nomCommande: string, stock: T[]): T | null {
  const pn = String(nomCommande || '').trim().toLowerCase();
  if (!pn) return null;
  const exact = stock.find(s => String(s.name || '').trim().toLowerCase() === pn);
  if (exact) return exact;

  const mots = motsProduit(pn);
  const motsO = new Set(mots);
  const coulO = new Set(mots.filter(m => COULEURS.has(m)));
  const modeleO = mots.filter(m => !COULEURS.has(m));

  let meilleur: T | null = null;
  let meilleurScore = 0;
  for (const s of stock) {
    const ms = motsProduit(s.name);
    if (!ms.length) continue;
    const coulS = new Set(ms.filter(m => COULEURS.has(m)));
    const modeleS = ms.filter(m => !COULEURS.has(m));
    // Hijab d'un côté seulement : autre modèle.
    if (motsO.has('hijab') !== ms.includes('hijab')) continue;
    // Couleur : l'une doit contenir l'autre (« rose » ↔ « rose baby » OK,
    // « bordeaux » ↔ « rose baby » refusé). Stock coloré + commande sans
    // couleur : impossible de savoir laquelle, on ne devine pas.
    if (coulS.size && (!coulO.size || !(inclus(coulO, coulS) || inclus(coulS, coulO)))) continue;
    // Modèle : tous les mots du modèle stock doivent être dans la commande.
    const communs = modeleS.filter(m => motsO.has(m)).length;
    if (communs < Math.min(2, modeleS.length) || communs < modeleS.length - 1) continue;
    if (modeleO.length && communs === 0) continue;
    const memeCouleur = coulS.size > 0 && coulS.size === coulO.size && inclus(coulS, coulO);
    const score = communs + (memeCouleur ? 10 : coulS.size ? 5 : 0) - Math.abs(modeleS.length - modeleO.length) * 0.1;
    if (score > meilleurScore) { meilleurScore = score; meilleur = s; }
  }
  return meilleur;
}
