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

/* ── Numéros de l'étranger (cliente au Golfe, en Europe…) ──
 * Indicatifs les plus courants pour une boutique marocaine. Le plus long
 * préfixe gagne (« 1 » ne doit pas avaler « 1xx »…). */
const PAYS = [
  ['212', 'MA', 'Maroc'], ['213', 'DZ', 'Algérie'], ['216', 'TN', 'Tunisie'], ['218', 'LY', 'Libye'],
  ['222', 'MR', 'Mauritanie'], ['221', 'SN', 'Sénégal'], ['225', 'CI', "Côte d'Ivoire"], ['20', 'EG', 'Égypte'],
  ['966', 'SA', 'Arabie saoudite'], ['971', 'AE', 'Émirats arabes unis'], ['974', 'QA', 'Qatar'],
  ['965', 'KW', 'Koweït'], ['973', 'BH', 'Bahreïn'], ['968', 'OM', 'Oman'], ['962', 'JO', 'Jordanie'],
  ['961', 'LB', 'Liban'], ['964', 'IQ', 'Irak'], ['90', 'TR', 'Turquie'],
  ['33', 'FR', 'France'], ['34', 'ES', 'Espagne'], ['39', 'IT', 'Italie'], ['32', 'BE', 'Belgique'],
  ['31', 'NL', 'Pays-Bas'], ['49', 'DE', 'Allemagne'], ['44', 'GB', 'Royaume-Uni'], ['41', 'CH', 'Suisse'],
  ['351', 'PT', 'Portugal'], ['352', 'LU', 'Luxembourg'], ['43', 'AT', 'Autriche'], ['353', 'IE', 'Irlande'],
  ['45', 'DK', 'Danemark'], ['46', 'SE', 'Suède'], ['47', 'NO', 'Norvège'], ['48', 'PL', 'Pologne'],
  ['7', 'RU', 'Russie'], ['86', 'CN', 'Chine'], ['61', 'AU', 'Australie'], ['1', 'US', 'États-Unis / Canada'],
].sort((a, b) => b[0].length - a[0].length);

const drapeau = (iso) => String.fromCodePoint(...[...iso].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));

/** Chiffres internationaux (sans « + ») d'un numéro étranger, sinon ''.
 *  Accepte « +966 56… », « 00966 56… » et « 96656… » (indicatif connu). */
export function numeroEtranger(s) {
  const brut = String(s || '').trim();
  let d = brut.replace(/\D/g, '');
  if (!d || numeroLocal(brut)) return '';
  const explicite = /^\s*(\+|00)/.test(brut);
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('212')) return '';
  const pays = PAYS.find(([code]) => d.startsWith(code));
  if (!pays) return '';
  if (!explicite && d.length < 10) return '';
  return d.length >= 8 && d.length <= 15 ? d : '';
}

/** Pays d'un numéro : { iso, nom, drapeau, indicatif } (Maroc pour un 06/07). */
export function paysDuNumero(s) {
  if (numeroLocal(s)) return { iso: 'MA', nom: 'Maroc', drapeau: drapeau('MA'), indicatif: '212' };
  const d = numeroEtranger(s);
  if (!d) return null;
  const [indicatif, iso, nom] = PAYS.find(([code]) => d.startsWith(code));
  return { iso, nom, drapeau: drapeau(iso), indicatif };
}

/** « +966 560020779 » : lisible, indicatif séparé. */
export function formatInternational(s) {
  const d = numeroEtranger(s);
  if (!d) return '';
  const p = paysDuNumero(s);
  return `+${p.indicatif} ${d.slice(p.indicatif.length)}`;
}

export function telephoneWhatsApp(order) {
  const r = order?.recipient || {};
  const etranger = numeroEtranger(r.whatsapp);
  return numeroLocal(r.whatsapp)
    || (etranger ? '+' + etranger : '')
    || numeroDansNote(order?.note, r.phone)
    || String(r.phone || '');
}

/** Numéro au format wa.me : 212 sans le 0 au Maroc, indicatif du pays
 *  sinon (un numéro saoudien saisi « +966… » ne devient pas un « 212… »). */
export function numeroWaMe(tel) {
  const n = numeroLocal(tel);
  if (n) return '212' + n.slice(1);
  const e = numeroEtranger(tel);
  if (e) return e;
  const d = String(tel || '').replace(/\D/g, '');
  return d.length === 9 ? '212' + d : d;
}

/** Note livraison avec la ligne « Numéro WhatsApp : 06… » (ajoutée ou
 *  remplacée quand un numéro WhatsApp est saisi). */
export function noteAvecWhatsApp(note, whatsapp) {
  const n = numeroLocal(whatsapp);
  const etr = formatInternational(whatsapp);
  // Pas de numéro WhatsApp reconnu : la note reste telle quelle.
  if (!n && !etr) return String(note || '');
  const sans = String(note || '').split('\n').filter(l => !/^\s*num[ée]ro whatsapp\s*:/i.test(l)).join('\n').trim();
  const ligne = n ? `Numéro WhatsApp : ${n}` : `Numéro WhatsApp : ${etr} (${paysDuNumero(whatsapp).nom})`;
  return [sans, ligne].filter(Boolean).join('\n');
}
