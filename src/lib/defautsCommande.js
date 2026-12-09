/* Valeurs par défaut d'une nouvelle commande :
 * - prix : 1 pièce → 250 DH, 2 pièces → 450 DH (au-delà : à saisir) ;
 * - livreur : Ozon Express (le nom exact tel qu'enregistré dans les livreurs). */

export function prixParDefaut(qteTotale) {
  const n = Number(qteTotale) || 0;
  if (n === 1) return 250;
  if (n === 2) return 450;
  return null;
}

export function livreurParDefaut(livreurs) {
  let liste = livreurs;
  if (!Array.isArray(liste)) {
    try { liste = JSON.parse(localStorage.getItem('livreurs') || '[]'); } catch { liste = []; }
  }
  const ozon = (liste || []).find(l => l && l.statut !== false && /ozon/i.test(l.nom || ''));
  return ozon?.nom || '';
}
