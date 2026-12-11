/* Commande réservée sur la boutique (taille en rupture, arrivage attendu) :
 * elle reste hors de « À Confirmer » tant que l'admin ne l'y a pas envoyée
 * depuis /store/reservations (recipient.reservation.envoyee). Les toutes
 * premières réservations, d'avant ce champ, se reconnaissent à leur note.
 * Même règle que shop/src/lib/precommande.js (reservationEnAttente). */
const RE_NOTE = /⏳\s*RÉSERVATION/i;

export function reservationEnAttente(o) {
  if (!o || o.status !== 'nouveau') return false;
  const r = o.recipient?.reservation;
  if (r) return !r.envoyee;
  return RE_NOTE.test(o.note || '');
}

/** Date d'arrivage 'YYYY-MM-DD' (champ, ou relue dans la note des anciennes). */
export function dateArrivage(o, now = new Date()) {
  if (o?.recipient?.reservation?.date) return o.recipient.reservation.date;
  const m = /disponible le \S+ (\d{2})\/(\d{2})/i.exec(o?.note || '');
  return m ? `${now.getFullYear()}-${m[2]}-${m[1]}` : null;
}

const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
/** '2026-12-08' → 'mar. 08/12'. */
export function arrivageTexte(date) {
  const [a, m, j] = String(date || '').split('-').map(Number);
  const d = new Date(a, m - 1, j);
  if (!a || Number.isNaN(d.getTime())) return '';
  return `${JOURS[d.getDay()]} ${String(j).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/** Cliente jointe et d'accord : la commande reste réservée (pas expédiée)
 *  jusqu'à l'arrivage, mais on sait qu'elle est confirmée. */
export const confirmeeAvecCliente = (o) => !!o?.recipient?.reservation?.confirmeeClient;

export function avecConfirmationCliente(o, oui) {
  const r = o.recipient?.reservation || { date: dateArrivage(o) };
  return { ...o, recipient: { ...o.recipient, reservation: { ...r, confirmeeClient: oui } } };
}

/** Statut personnalisé « Réservé » créé dans les états (valeur ou libellé). */
export function statutReserve(status, statuses = []) {
  const RE = /r[ée]serv/i;
  if (RE.test(String(status || ''))) return true;
  const def = (statuses || []).find(s => s?.value === status);
  return !!def && RE.test(String(def.label || ''));
}

/** Commande à montrer dans l'onglet « Réservé » : réservation du site en
 *  attente, ou commande passée à la main dans un statut « Réservé ». */
export function dansOngletReserve(o, statuses = []) {
  if (!o || o.is_deleted) return false;
  return reservationEnAttente(o) || statutReserve(o.status, statuses);
}

/** Statut dont la valeur ou le libellé correspond au motif (statuts créés
 *  dans « États », ex. « En attente stock »). */
export function statutCorrespond(status, statuses = [], motif) {
  const RE = new RegExp(motif, 'i');
  if (RE.test(String(status || ''))) return true;
  const def = (statuses || []).find(s => s?.value === status);
  return !!def && RE.test(String(def.label || ''));
}
