/* Numéro WhatsApp d'une cliente : certaines ont deux numéros, un pour
 * l'appel (recipient.phone) et un autre pour WhatsApp. Ordre de priorité :
 * 1. le champ « WhatsApp » de la commande (recipient.whatsapp) ;
 * 2. un autre numéro marocain écrit dans la note ;
 * 3. le numéro principal. */

const RE_NUM = /(?:\+|00)?212[\s.-]?[5-7](?:[\s.-]?\d){8}|\b0[5-7](?:[\s.-]?\d){8}\b/g;

/** '06 12-34 56 78' / '+212612345678' → '0612345678' (sinon ''). */
export function numeroLocal(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.startsWith('00212')) d = d.slice(5);
  else if (d.startsWith('212')) d = d.slice(3);
  if (d.length === 9) d = '0' + d;
  return /^0[5-7]\d{8}$/.test(d) ? d : '';
}

/** Autre numéro trouvé dans la note (différent du numéro principal). */
export function numeroDansNote(note, principal) {
  const p = numeroLocal(principal);
  for (const m of String(note || '').match(RE_NUM) || []) {
    const n = numeroLocal(m);
    if (n && n !== p) return n;
  }
  return '';
}

export function telephoneWhatsApp(order) {
  const r = order?.recipient || {};
  return numeroLocal(r.whatsapp)
    || numeroDansNote(order?.note, r.phone)
    || String(r.phone || '');
}

/** Numéro au format wa.me (212 sans le 0). */
export function numeroWaMe(tel) {
  const n = numeroLocal(tel);
  return n ? '212' + n.slice(1) : String(tel || '').replace(/\D/g, '');
}

/** Note livraison avec la ligne « Numéro WhatsApp : 06… » (ajoutée ou
 *  remplacée quand un numéro WhatsApp est saisi). */
export function noteAvecWhatsApp(note, whatsapp) {
  // Pas de numéro WhatsApp saisi : la note reste telle quelle.
  if (!numeroLocal(whatsapp)) return String(note || '');
  const sans = String(note || '').split('\n').filter(l => !/^\s*num[ée]ro whatsapp\s*:/i.test(l)).join('\n').trim();
  const n = numeroLocal(whatsapp);
  if (!n) return sans;
  return [sans, `Numéro WhatsApp : ${n}`].filter(Boolean).join('\n');
}
