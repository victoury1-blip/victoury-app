import React from 'react';
import { RE_RELANCE, BadgeRelance } from './BadgeRelance';

/* Nettoie une note : retire les segments identiques répétés (anciennes données
   « Note interne: X Note interne: X ») pour n'afficher qu'une seule fois. */
export function dedupeNote(note) {
  if (!note) return note;
  let lines = String(note).split(/\n+/).map(l => l.trim()).filter(Boolean);
  lines = lines.filter((l, i) => lines.indexOf(l) === i);
  lines = lines.filter((l, i) => !lines.some((o, j) => j !== i && o.length > l.length && o.includes(l)));
  return lines.join('\n');
}

/* Affichage d'une note de commande, identique dans Commandes et dans la
   Liste des colis : réservation (violet), relance (badge), texte automatique
   (gris), notes internes de l'équipe (ambre), note livraison (rouge). */
export default function NoteCommande({ note, noteLivraison }) {
  const lignes = dedupeNote(note || '').split('\n').map(l => l.trim()).filter(Boolean);
  const internes = lignes.filter(l => /^note interne\s*:/i.test(l)).map(l => l.replace(/^note interne\s*:\s*/i, ''));
  const reservations = lignes.filter(l => /^⏳\s*RÉSERVATION/i.test(l));
  const relance = lignes.some(l => RE_RELANCE.test(l));
  const autres = lignes.filter(l => !/^note interne\s*:/i.test(l) && !/^⏳\s*RÉSERVATION/i.test(l) && !RE_RELANCE.test(l));
  return (
    <>
      {reservations.length > 0 && (
        <p className="text-xs font-bold text-white bg-violet-600 rounded-lg px-2 py-1.5 leading-relaxed shadow-sm">
          ⏳ RÉSERVATION
        </p>
      )}
      {relance && <BadgeRelance />}
      {autres.length > 0 && (
        <p className="text-xs text-gray-600 leading-relaxed line-clamp-3 whitespace-pre-line">{autres.join('\n')}</p>
      )}
      {internes.map((t, i) => (
        <p key={i} dir="auto" className="text-xs font-semibold text-amber-900 bg-amber-50 border-l-4 border-amber-400 rounded px-2 py-1.5 leading-relaxed whitespace-pre-line">
          📝 {t}
        </p>
      ))}
      {noteLivraison && (
        <p className={`text-xs text-red-600 font-semibold leading-relaxed whitespace-pre-line ${lignes.length ? 'pt-2 border-t border-gray-200' : ''}`}>
          Note livraison:<br />{noteLivraison}
        </p>
      )}
    </>
  );
}
