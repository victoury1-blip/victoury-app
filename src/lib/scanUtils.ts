/**
 * Logique métier partagée des scanners (Ramassage, Retour, Liste des Colis).
 */

export interface Order {
  id: string;
  trackingNumber?: string;
  ozoneTracking?: string;
  status: string;
  recipient?: {
    name?: string;
    phone?: string;
    city?: string;
    address?: string;
    delivery?: string;
  };
  price?: number;
  products?: Array<{ name?: string; color?: string; size?: string; qty?: number; retour?: boolean }>;
  product?: { name?: string };
  recu?: boolean;
  [key: string]: unknown;
}

export type ScanCheck =
  | { ok: true }
  | { ok: false; reason: 'not_found' | 'deja_expedier' | 'statut_invalide' };

/** Statuts acceptés au scan retour. */
export const RETOUR_ACCEPTED: ReadonlySet<string> = new Set(['pret_retour', 'retour_recu', 'annule', 'change', 'refuse']);

/**
 * Statut d'un colis une fois rentré au dépôt.
 *
 * Le scan se contentait auparavant de cocher « Reçu » sans toucher au statut :
 * la marchandise était physiquement revenue, mais la Liste des Colis continuait
 * de l'afficher « Prêt retour » ou « Refusé », et rien ne distinguait ce qui
 * était rentré de ce qui était encore dehors.
 *
 * Un échange revient sous son propre statut : la pièce repart chez le client,
 * ce n'est pas le même travail qu'un retour définitif.
 */
export function retourTargetStatus(status: string): string {
  if (status === 'change' || status === 'echange_recu') return 'echange_recu';
  return 'retour_recu';
}

/** Seul statut ramassable : passe à "expedier" au scan. */
export const RAMASSAGE_ACCEPTED = 'att_ramassage';

/**
 * Retrouve une commande par ID, tracking ou tracking Ozon (insensible à la casse).
 */
export function findOrderByCode(orders: Order[], rawCode: unknown): Order | undefined {
  const code = String(rawCode ?? '').trim();
  if (!code) return undefined;
  const lower = code.toLowerCase();
  return orders.find(o =>
    o.id === code ||
    o.trackingNumber === code ||
    o.ozoneTracking === code ||
    String(o.id || '').toLowerCase() === lower ||
    String(o.trackingNumber || '').toLowerCase() === lower ||
    String(o.ozoneTracking || '').toLowerCase() === lower
  );
}

/** Règle métier du scan ramassage. */
export function checkRamassageScan(order: Order | undefined): ScanCheck {
  if (!order) return { ok: false, reason: 'not_found' };
  if (order.status === 'expedier') return { ok: false, reason: 'deja_expedier' };
  if (order.status !== RAMASSAGE_ACCEPTED) return { ok: false, reason: 'statut_invalide' };
  return { ok: true };
}

/** Règle métier du scan retour. */
/** Colis livré dont un article revient (retour partiel) : accepté au scan, statut gardé. */
export const estRetourPartielScan = (order: Order | undefined): boolean =>
  !!order && ['livre', 'change', 'echange_recu'].includes(order.status) && !!order.products?.some(p => p?.retour);

export function checkRetourScan(order: Order | undefined): ScanCheck {
  if (!order) return { ok: false, reason: 'not_found' };
  if (estRetourPartielScan(order)) return { ok: true };
  if (!RETOUR_ACCEPTED.has(order.status)) return { ok: false, reason: 'statut_invalide' };
  return { ok: true };
}
