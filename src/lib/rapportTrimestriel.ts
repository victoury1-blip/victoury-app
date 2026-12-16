/* Déclaration trimestrielle de l'auto-entrepreneur (Maroc).
 *
 * Ce qu'on déclare : le CHIFFRE D'AFFAIRES ENCAISSÉ du trimestre (commandes
 * livrées / échanges encaissés), avant toute déduction — l'impôt est de 0,5 %
 * de ce montant pour une activité commerciale, sans déduire les frais. Les
 * dépenses (livraison, publicité, achats) ne changent pas l'impôt : elles sont
 * là pour le suivi et pour le comptable, et le détail des encaissements sert de
 * registre des recettes (justificatifs à conserver).
 *
 * Même définition du CA et de la date que le rapport annuel (rapportAnnuel.js),
 * pour que la somme des 4 trimestres retombe exactement sur l'année. */

import { dateCommande, STATUTS_CA } from './rapportAnnuel';
import { estImportSheet } from './colisRetours';

export const TAUX_IMPOT = 0.005; // commerce / industrie / artisanat
export const PLAFOND_ANNUEL = 500000; // DH, activité commerciale

// Colis partis chez le livreur et revenus sans encaissement.
const STATUTS_ECHEC = new Set(['refuse', 'retour_recu', 'pret_retour']);
// Colis que le livreur a transportés : il facture des frais, livré ou non.
const STATUTS_AVEC_FRAIS = new Set(['livre', 'change', 'echange_recu', 'refuse', 'retour_recu', 'pret_retour']);

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

type Produit = { name?: string; qty?: number | string };
type Commande = {
  id: string;
  status?: string;
  price?: number | string;
  echange?: boolean;
  is_deleted?: boolean;
  isDeleted?: boolean;
  dateAdded?: string;
  createdAt?: string;
  recipient?: { name?: string; city?: string; delivery?: string };
  products?: Produit[];
  product?: Produit;
};
type Facture = { colis?: { orderId?: string; fraisLivraison?: number }[] };
type Depense = { date?: string; amount?: number; category?: string; label?: string };

export function trimestreDe(d: Date): number {
  return Math.floor(d.getMonth() / 3) + 1;
}

/** Dernier jour pour déclarer et payer : fin du mois qui suit le trimestre. */
export function echeance(annee: number, trimestre: number): Date {
  // mois suivant le trimestre = 3*t (0-based) ; jour 0 du mois d'après = son dernier jour
  return new Date(annee, 3 * trimestre + 1, 0);
}

export function libelleTrimestre(annee: number, t: number): string {
  return `T${t} ${annee} (${MOIS[3 * (t - 1)]} – ${MOIS[3 * (t - 1) + 2]})`;
}

function prix(o: Commande): number {
  const v = parseFloat(String(o.price ?? ''));
  return Number.isFinite(v) ? v : 0;
}

function produits(o: Commande): Produit[] {
  return o.products?.length ? o.products : (o.product ? [o.product] : []);
}

function isoJour(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function rapportTrimestriel(params: {
  orders: Commande[];
  annee: number;
  trimestre: number;
  factures?: Facture[];
  depenses?: Depense[];
  coutUnitaire?: (nomProduit: string) => number;
}) {
  const { orders, annee, trimestre, factures = [], depenses = [], coutUnitaire } = params;

  const fraisParCommande = new Map<string, number>();
  for (const f of factures) for (const c of f.colis || []) {
    if (c.orderId && !fraisParCommande.has(c.orderId)) fraisParCommande.set(c.orderId, Number(c.fraisLivraison) || 0);
  }

  const mois = [0, 1, 2].map(i => ({ nom: MOIS[3 * (trimestre - 1) + i], commandes: 0, livrees: 0, ca: 0 }));
  const livreurs = new Map<string, { livreur: string; envoyes: number; livrees: number; echecs: number; ca: number; frais: number }>();
  const encaissements: { date: string; id: string; client: string; ville: string; livreur: string; montant: number }[] = [];
  // Origine : saisies dans l'appli, ou importées de Google Sheets.
  const sources = { app: { commandes: 0, livrees: 0, ca: 0 }, sheet: { commandes: 0, livrees: 0, ca: 0 } };
  let commandes = 0, livrees = 0, echecs = 0, ca = 0, fraisLivraison = 0, achats = 0, caAnneeAvant = 0;

  for (const o of orders || []) {
    if (!o || o.is_deleted || o.isDeleted) continue;
    const d = dateCommande(o);
    if (!d || d.getFullYear() !== annee) continue;
    const t = trimestreDe(d);
    const encaisse = STATUTS_CA.has(o.status || '');
    if (t < trimestre && encaisse) caAnneeAvant += prix(o);
    if (t !== trimestre) continue;

    const m = mois[d.getMonth() - 3 * (trimestre - 1)];
    commandes++; m.commandes++;
    const src = estImportSheet(o) ? sources.sheet : sources.app;
    src.commandes++;
    const nomLivreur = (o.recipient?.delivery || 'Sans livreur').trim() || 'Sans livreur';
    const lv = livreurs.get(nomLivreur) || { livreur: nomLivreur, envoyes: 0, livrees: 0, echecs: 0, ca: 0, frais: 0 };
    const frais = STATUTS_AVEC_FRAIS.has(o.status || '') ? (fraisParCommande.get(o.id) || 0) : 0;
    if (encaisse || STATUTS_ECHEC.has(o.status || '')) lv.envoyes++;
    lv.frais += frais;
    fraisLivraison += frais;

    if (encaisse) {
      const montant = prix(o);
      livrees++; m.livrees++; lv.livrees++;
      ca += montant; m.ca += montant; lv.ca += montant;
      src.livrees++; src.ca += montant;
      encaissements.push({
        date: isoJour(d), id: o.id, client: o.recipient?.name || '', ville: o.recipient?.city || '',
        livreur: nomLivreur, montant,
      });
      // Achat de la marchandise vendue (estimé au prix d'achat du stock). Un
      // échange ne coûte rien de plus : payé sur la commande d'origine.
      if (coutUnitaire && !o.echange) {
        for (const p of produits(o)) {
          if (!p?.name) continue;
          achats += (coutUnitaire(p.name) || 0) * (Number(p.qty) || 1);
        }
      }
    } else if (STATUTS_ECHEC.has(o.status || '')) {
      echecs++; lv.echecs++;
    }
    livreurs.set(nomLivreur, lv);
  }

  const debut = isoJour(new Date(annee, 3 * (trimestre - 1), 1));
  const fin = isoJour(new Date(annee, 3 * trimestre, 0));
  const depensesTrim = depenses.filter(x => {
    const j = String(x.date || '').slice(0, 10);
    return j >= debut && j <= fin;
  });
  const publicite = depensesTrim.filter(x => ['facebook', 'tiktok'].includes(x.category || 'facebook'))
    .reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const autres = depensesTrim.filter(x => !['facebook', 'tiktok'].includes(x.category || 'facebook'))
    .reduce((s, x) => s + (Number(x.amount) || 0), 0);

  encaissements.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const caCumule = caAnneeAvant + ca;
  const totalDepenses = fraisLivraison + publicite + autres + achats;

  return {
    annee, trimestre,
    libelle: libelleTrimestre(annee, trimestre),
    echeance: echeance(annee, trimestre),
    commandes, livrees, echecs,
    tauxLivraison: livrees + echecs ? livrees / (livrees + echecs) : 0,
    ca,
    impot: Math.round(ca * TAUX_IMPOT * 100) / 100,
    mois,
    livreurs: [...livreurs.values()].sort((a, b) => b.ca - a.ca),
    depenses: { fraisLivraison, publicite, autres, achats, total: totalDepenses },
    resultat: ca - totalDepenses,
    caCumule,
    partPlafond: caCumule / PLAFOND_ANNUEL,
    encaissements,
    sources,
  };
}

export type RapportTrimestriel = ReturnType<typeof rapportTrimestriel>;
