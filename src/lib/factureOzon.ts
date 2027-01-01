/* Facture PDF d'Ozon Express → lignes → commandes de l'app.
 *
 * Le PDF d'Ozon est un tableau : N°, Code d'envoi (code VI… + téléphone
 * l'un sous l'autre), Date de ramassage, Date de livraison, Status, Ville,
 * Crbt, Frais, Total. On lit les morceaux de texte avec leur position, on
 * repère les colonnes par l'en-tête, et chaque ligne du tableau commence à
 * un code d'envoi.
 */

export type MorceauTexte = { str: string; x: number; y: number; w?: number };
export type PagePdf = MorceauTexte[];

export type LigneOzon = {
  code: string;
  telephone: string;
  statutTexte: string;
  statut: 'livre' | 'refuse' | 'annule' | 'change' | null;
  ville: string;
  crbt: number;
  frais: number;
  total: number;
  dateLivraison: string;
};

export type TotauxOzon = { totalColis: number | null; totalFrais: number | null; totalNet: number | null };

const sansAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function statutOzon(s: string): LigneOzon['statut'] {
  const t = sansAccents(s || '');
  if (!t.trim()) return null;
  if (/echang|chang/.test(t)) return 'change';
  if (/livr/.test(t)) return 'livre';
  if (/refus|retour|rejet/.test(t)) return 'refuse';
  if (/annul/.test(t)) return 'annule';
  return null;
}

const RE_CODE = /^(?:VI|VICT)[A-Z]*\d{3,}$/i;
const RE_TEL = /^(?:\+?212|0)\d{9}$/;
const montant = (s: string): number | null => {
  const m = /(-?\d[\d\s.,]*)\s*(?:DH|MAD)?$/i.exec(s.trim());
  if (!m) return null;
  const n = Number(m[1].replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/* Colonnes d'après l'en-tête de la page : x de début de chaque titre. */
function colonnes(page: PagePdf) {
  // Les titres sont sur la ligne du « Crbt » ; « Total » revient plus bas
  // (ligne des totaux), on ne regarde donc que cette ligne d'en-tête.
  const crbt = page.find(m => /^(crbt|cod|montant)$/.test(sansAccents(m.str).trim()));
  const entete = crbt ? page.filter(m => Math.abs(m.y - crbt.y) < 10) : page;
  const trouve = (re: RegExp) => entete.find(m => re.test(sansAccents(m.str).trim()))?.x ?? null;
  return {
    code: trouve(/^code/),
    ramassage: trouve(/ramassage/),
    livraison: trouve(/^date de livraison|livraison$/),
    status: trouve(/^stat/),
    ville: trouve(/^ville/),
    crbt: trouve(/^crbt|^cod$|^montant/),
    frais: trouve(/^frais$/),
    total: trouve(/^total$/),
  };
}

export function lireLignesOzon(pages: PagePdf[]): LigneOzon[] {
  const lignes: LigneOzon[] = [];
  let cols: ReturnType<typeof colonnes> | null = null;
  for (const page of pages) {
    const c = colonnes(page);
    if (c.crbt != null && c.frais != null) cols = c; // page suivante sans en-tête : on garde les précédentes
    if (!cols) continue;
    const K = cols;
    // Les PDF ont l'origine en bas : y grand = haut de page. On trie de haut en bas.
    const items = page.filter(m => m.str.trim()).slice().sort((a, b) => b.y - a.y || a.x - b.x);
    const codes = items.filter(m => RE_CODE.test(m.str.trim()));
    codes.forEach((cm, i) => {
      const yHaut = cm.y + 6;
      const yBas = i + 1 < codes.length ? codes[i + 1].y + 6 : cm.y - 30;
      const bande = items.filter(m => m.y <= yHaut && m.y > yBas);
      const dans = (x0: number | null, x1: number | null) => bande
        .filter(m => (x0 == null || m.x >= x0 - 3) && (x1 == null || m.x < x1 - 3))
        .sort((a, b) => b.y - a.y || a.x - b.x)
        .map(m => m.str.trim());
      const ordre = [K.status, K.ville, K.crbt, K.frais, K.total].filter((v): v is number => v != null).sort((a, b) => a - b);
      const suivante = (x: number | null) => (x == null ? null : ordre.find(v => v > x) ?? null);
      const telephone = bande.map(m => m.str.replace(/\s/g, '')).find(s => RE_TEL.test(s)) || '';
      const statutTexte = dans(K.status, suivante(K.status)).join(' ');
      const ville = dans(K.ville, suivante(K.ville)).join(' ');
      const num = (x: number | null) => montant(dans(x, suivante(x)).join(' ')) ?? 0;
      const dates = bande.map(m => m.str.trim()).filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s));
      lignes.push({
        code: cm.str.trim().toUpperCase(),
        telephone,
        statutTexte,
        statut: statutOzon(statutTexte),
        ville,
        crbt: num(K.crbt),
        frais: num(K.frais),
        total: num(K.total),
        dateLivraison: dates[dates.length - 1] || '',
      });
    });
  }
  // Même code deux fois (ligne coupée entre deux pages) : on garde la première.
  const vus = new Set<string>();
  return lignes.filter(l => (vus.has(l.code) ? false : (vus.add(l.code), true)));
}

/* « Total Colis / Total Frais Colis / Total Net » du récapitulatif. */
export function lireTotauxOzon(pages: PagePdf[]): TotauxOzon {
  const res: TotauxOzon = { totalColis: null, totalFrais: null, totalNet: null };
  for (const page of pages) {
    const items = page.filter(m => m.str.trim());
    for (const m of items) {
      const t = sansAccents(m.str).trim();
      const cle = t === 'total colis' ? 'totalColis' : t === 'total frais colis' ? 'totalFrais' : t === 'total net' ? 'totalNet' : null;
      if (!cle) continue;
      const voisin = items
        .filter(o => o !== m && Math.abs(o.y - m.y) < 4 && o.x > m.x && /\d/.test(o.str))
        .sort((a, b) => a.x - b.x)[0];
      const v = voisin ? montant(voisin.str) : null;
      if (v != null) res[cle] = v;
    }
  }
  return res;
}

/* ─── Rapprochement avec les commandes ─── */

type Commande = {
  id: string;
  trackingNumber?: string | null;
  ozoneTracking?: string | null;
  price?: number;
  status?: string;
  isDeleted?: boolean;
  is_deleted?: boolean;
  recipient?: { phone?: string; delivery?: string; city?: string; name?: string };
};

export type Rapprochement<T extends Commande> = {
  ligne: LigneOzon;
  commande: T | null;
  par: 'code' | 'telephone' | null;
  /** Plusieurs commandes avec ce téléphone : choix le plus probable, à vérifier. */
  douteux: boolean;
  ecartPrix: number; // crbt Ozon − prix dans l'app (livrés seulement)
};

export const telNeuf = (t?: string | null) => String(t || '').replace(/\D/g, '').slice(-9);

export function rapprocher<T extends Commande>(lignes: LigneOzon[], commandes: T[]): Rapprochement<T>[] {
  const actives = commandes.filter(o => !o.isDeleted && !o.is_deleted);
  const parCode = new Map<string, T>();
  for (const o of actives) {
    for (const k of [o.trackingNumber, o.ozoneTracking, o.id]) {
      const c = String(k || '').trim().toUpperCase();
      if (c && !parCode.has(c)) parCode.set(c, o);
    }
  }
  const parTel = new Map<string, T[]>();
  for (const o of actives) {
    const t = telNeuf(o.recipient?.phone);
    if (t.length === 9) parTel.set(t, [...(parTel.get(t) || []), o]);
  }
  const pris = new Set<string>();
  const res: Rapprochement<T>[] = [];
  // D'abord les codes (sûrs), puis les téléphones parmi ce qui reste.
  for (const l of lignes) {
    const o = parCode.get(l.code) || null;
    if (o) pris.add(o.id);
    res.push({ ligne: l, commande: o, par: o ? 'code' : null, douteux: false, ecartPrix: 0 });
  }
  for (const r of res) {
    if (r.commande) continue;
    const cands = (parTel.get(telNeuf(r.ligne.telephone)) || []).filter(o => !pris.has(o.id));
    if (!cands.length) continue;
    const ozon = cands.filter(o => /ozon/i.test(o.recipient?.delivery || ''));
    const pool = ozon.length ? ozon : cands;
    const memePrix = pool.filter(o => Number(o.price || 0) === r.ligne.crbt);
    const choisi = (memePrix[0] || pool[0]) as T;
    pris.add(choisi.id);
    r.commande = choisi;
    r.par = 'telephone';
    r.douteux = (memePrix.length || pool.length) > 1;
  }
  for (const r of res) {
    if (r.commande && r.ligne.statut === 'livre') r.ecartPrix = r.ligne.crbt - Number(r.commande.price || 0);
  }
  return res;
}
