/* Note « Livré : X · Retourné : Y » ajoutée automatiquement aux commandes
   confirmées, à partir de l'historique Ozon du numéro du client. */
export const RE_NOTE_HISTO = /Livr[ée]\s*:\s*\d+\s*[·.|-]?\s*Retourn[ée]\s*:\s*\d+/i;

export const ligneHistorique = (livres, retournes) => `Livré : ${Number(livres) || 0} · Retourné : ${Number(retournes) || 0}`;

import { A_CONFIRMER_STATUSES } from '../data/colisPipeline';

const STATUTS = new Set(['confirme', ...A_CONFIRMER_STATUSES]);

/** Commande à confirmer / confirmée dont la note n'a pas encore l'historique. */
export const aCompleter = (o) =>
  STATUTS.has(o?.status) && !o.is_deleted
  && String(o.recipient?.phone || '').replace(/\D/g, '').length >= 9
  && !RE_NOTE_HISTO.test(String(o.note || ''));

export const noteAvecHistorique = (note, livres, retournes) =>
  [String(note || '').trim(), ligneHistorique(livres, retournes)].filter(Boolean).join('\n');

export function telNu(phone) {
  const p = String(phone || '').replace(/[\s\-.]/g, '');
  return p.startsWith('+212') ? '0' + p.slice(4) : p.startsWith('212') ? '0' + p.slice(3) : p;
}
