/* Rapport annuel (pour le comptable / la déclaration) : par mois, nombre de
 * commandes, livrées, et chiffre d'affaires encaissé (livré / échange) —
 * même définition que la carte « Chiffre d'affaires (livré) » des Statistiques. */

export const STATUTS_CA = new Set(['livre', 'change', 'echange_recu']);

export const MOIS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

function parseDate(s) {
  if (!s) return null;
  const t = String(s).trim();
  let m = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  return null;
}

/** Date réelle de la commande : dateAdded d'abord (les anciennes commandes
 *  importées en juillet ont un createdAt = jour de l'import), sinon createdAt. */
export function dateCommande(o) {
  const d0 = parseDate(o?.dateAdded);
  if (d0) return d0;
  if (o?.createdAt) {
    const d = new Date(o.createdAt);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

export function rapportAnnuel(orders, annee) {
  const mois = MOIS_FR.map((nom, i) => ({ mois: i + 1, nom, commandes: 0, livrees: 0, ca: 0 }));
  for (const o of orders || []) {
    if (!o || o.is_deleted || o.isDeleted) continue;
    const d = dateCommande(o);
    if (!d || d.getFullYear() !== annee) continue;
    const m = mois[d.getMonth()];
    m.commandes++;
    if (STATUTS_CA.has(o.status)) {
      m.livrees++;
      m.ca += parseFloat(o.price) || 0;
    }
  }
  const total = mois.reduce((t, m) => ({
    commandes: t.commandes + m.commandes, livrees: t.livrees + m.livrees, ca: t.ca + m.ca,
  }), { commandes: 0, livrees: 0, ca: 0 });
  return { annee, mois, total };
}

/** Années présentes dans les commandes (plus récente d'abord). */
export function anneesDisponibles(orders) {
  const s = new Set();
  for (const o of orders || []) { const d = dateCommande(o); if (d) s.add(d.getFullYear()); }
  s.add(new Date().getFullYear());
  return [...s].sort((a, b) => b - a);
}
