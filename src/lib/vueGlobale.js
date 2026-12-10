/* Vue globale (comme le tableau de bord Volcano) : sur toutes les commandes
 * sorties (expédiées), par jour : sorties, livrées & changées, refusées &
 * annulées ; totaux + taux ; top 10 villes et top 10 produits livrés. */
import { dateCommande } from './rapportAnnuel';
import { COLIS_PIPELINE_SET } from '../data/colisPipeline';
import { estImportSheet } from './colisRetours';

export const LIVREES = new Set(['livre', 'change', 'echange_recu']);
export const ECHECS = new Set(['refuse', 'annule', 'retour', 'retour_recu', 'pret_retour', 'pas_rep_lv', 'injoignable']);

/** Commande partie chez le livreur (validée ou dans le circuit colis). */
export function estSortie(o) {
  if (!o || o.is_deleted || o.isDeleted) return false;
  // Colis historiques importés depuis Google Sheets : hors de cette vue.
  // (même règle que Retours & Annulés : marque « sheet », codes MIMA…, ou
  // code du tableur servant d'identifiant ET de code de suivi).
  if (estImportSheet(o)) return false;
  return !!o.validated || COLIS_PIPELINE_SET.has(o.status) || LIVREES.has(o.status);
}

const sansAccents = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const CASA = /^(casa|casablanca|cassablanca|casablance|casablan|dar ?el ?beida|الدار ?البيضاء|كازا)/;

/** Clé de regroupement d'une ville (Casablanca / casablanca / cassablanca / casa…). */
export function cleVille(v) {
  const k = sansAccents(v).toLowerCase().replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!k) return '';
  if (CASA.test(k)) return 'casablanca';
  return k;
}

const joli = (k) => k.replace(/(^|\s)\S/g, c => c.toUpperCase());

/** Clé de regroupement d'un produit : « Ensemble Sporte Noir » / « ensemble
 *  sport noir » / « Ensemble Sport  Noir » → même produit. */
export function cleProduit(nom) {
  return sansAccents(nom).toLowerCase()
    .replace(/\bsporte\b/g, 'sport')
    .replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const cleJour = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function vueGlobale(orders) {
  const parJour = new Map();
  const villes = new Map();
  const produits = new Map();
  const noms = new Map();
  let sorties = 0, livrees = 0, echecs = 0;

  for (const o of orders || []) {
    if (!estSortie(o)) continue;
    sorties++;
    const ok = LIVREES.has(o.status);
    const ko = ECHECS.has(o.status);
    if (ok) livrees++;
    if (ko) echecs++;

    const d = dateCommande(o);
    if (d) {
      const k = cleJour(d);
      const j = parJour.get(k) || { jour: k, sorties: 0, livrees: 0, echecs: 0 };
      j.sorties++; if (ok) j.livrees++; if (ko) j.echecs++;
      parJour.set(k, j);
    }

    if (ok) {
      const kv = cleVille(o.recipient?.city);
      if (kv) villes.set(kv, (villes.get(kv) || 0) + 1);
      const lignes = (o.products?.length ? o.products : [o.product]).filter(p => p?.name);
      for (const p of lignes) {
        const nom = String(p.name).trim();
        const k = cleProduit(nom);
        if (!k) continue;
        produits.set(k, (produits.get(k) || 0) + (Number(p.qty) || 1));
        // Nom affiché : l'orthographe la plus fréquente de ce produit.
        const v = noms.get(k) || new Map();
        v.set(nom, (v.get(nom) || 0) + 1);
        noms.set(k, v);
      }
    }
  }

  const jours = [...parJour.values()].sort((a, b) => a.jour.localeCompare(b.jour));
  const top = (m, n, fmt = (k) => k) => {
    const total = [...m.values()].reduce((s, x) => s + x, 0);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n)
      .map(([k, nb]) => ({ nom: fmt(k), nb, pct: total ? Math.round((nb / total) * 1000) / 10 : 0 }));
  };
  return {
    sorties, livrees, echecs,
    tauxSucces: sorties ? Math.round((livrees / sorties) * 100) : 0,
    tauxEchec: sorties ? Math.round((echecs / sorties) * 100) : 0,
    jours,
    topVilles: top(villes, 10, joli),
    topProduits: top(produits, 10, (k) => [...(noms.get(k) || new Map([[k, 1]])).entries()].sort((a, b) => b[1] - a[1])[0][0]),
  };
}
