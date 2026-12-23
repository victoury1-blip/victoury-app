/* Tous les versements faits au fournisseur, toutes factures confondues,
 * du plus récent au plus ancien. La date est saisie à la main (jj/mm/aaaa),
 * l'ordre d'enregistrement départage deux versements du même jour. */
export function dateVersement(s) {
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return 0;
  const an = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  return new Date(an, +m[2] - 1, +m[1]).getTime();
}

export function tousLesVersements(factures) {
  const liste = [];
  for (const f of factures || []) {
    (f.paiements || []).forEach((p, i) => liste.push({ ...p, factureId: f.id, factureRef: f.ref, ordre: i, t: dateVersement(p.date) }));
  }
  return liste.sort((a, b) => b.t - a.t || String(b.id || '').localeCompare(String(a.id || '')) || b.ordre - a.ordre);
}

export function totauxParMoyen(versements) {
  const t = { total: 0 };
  for (const v of versements) {
    const m = parseFloat(v.montant) || 0;
    t.total += m;
    const k = v.methode || 'especes';
    t[k] = (t[k] || 0) + m;
  }
  return t;
}
