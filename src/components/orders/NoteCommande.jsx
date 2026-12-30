import React from 'react';
import { RE_RELANCE, BadgeRelance } from './BadgeRelance';
import { RE_NOTE_HISTO } from '../../lib/noteHistoriqueOzon';
import { niveauClientOzon } from '../../lib/historiqueOzon';

const STYLE_HISTO = {
  vert: ['bg-emerald-50 text-emerald-800 border-emerald-400', '✅'],
  orange: ['bg-orange-50 text-orange-800 border-orange-400', '⚠️'],
  rouge: ['bg-red-50 text-red-700 border-red-500', '⛔'],
  nouveau: ['bg-sky-50 text-sky-800 border-sky-400', '🆕'],
};

/* « Livré : 10 · Retourné : 5 » : badge coloré selon la fiabilité du client. */
function BadgeHistorique({ texte }) {
  const m = /Livr[ée]\s*:\s*(\d+)[\s\S]*?Retourn[ée]\s*:\s*(\d+)/i.exec(texte);
  const l = Number(m?.[1] || 0), r = Number(m?.[2] || 0);
  const { niveau, taux } = niveauClientOzon(l, r);
  const [cls, ico] = STYLE_HISTO[niveau];
  return (
    <p className={`inline-flex items-center gap-1 text-[10px] leading-tight font-bold border-l-2 rounded px-1.5 py-0.5 whitespace-nowrap ${cls}`}>
      <span className="text-[9px]">{ico}</span>
      {niveau === 'nouveau' ? <span>Nouveau client</span> : (
        <span>Livré : {l} · Retourné : {r}{taux != null && <span className="font-medium opacity-75"> · {taux}%</span>}</span>
      )}
    </p>
  );
}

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
  const toutes = dedupeNote(note || '').split('\n').map(l => l.trim()).filter(Boolean);
  const histos = toutes.filter(l => RE_NOTE_HISTO.test(l) && l.replace(/^note interne\s*:\s*/i, '').length < 60);
  const lignes = toutes.filter(l => !histos.includes(l));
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
      {histos.slice(0, 1).map((t, i) => <BadgeHistorique key={i} texte={t} />)}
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
