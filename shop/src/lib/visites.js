import { supabase } from './supabase';
import { FUSEAU } from './fuseau';
import { sourceVisite } from './source';

/* Statistiques de visites maison (table shop_visites, voir visites.sql) :
 * le tableau de bord affiche Sessions / Ajouts au panier / Conversion sans
 * dépendre d'un compte Google Analytics. Aucune donnée personnelle : un
 * identifiant aléatoire par navigateur. Tout échec est silencieux — la
 * boutique ne doit jamais souffrir d'une statistique. */

const ROBOT = /bot|crawl|spider|slurp|headless|lighthouse|facebookexternalhit|preview|pingdom|vercel/i;
const CLE_VISITEUR = 'victoury_visiteur';

const jourLocal = () => new Date().toLocaleDateString('en-CA', { timeZone: FUSEAU });

export function estRobot(ua = '') { return !ua || ROBOT.test(ua); }

/** « mobile » / « tablette » / « ordinateur » d'après le navigateur. */
export function typeAppareil(ua = '') {
  if (/iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(ua)) return 'tablette';
  if (/Mobi|iPhone|iPod|Android|BlackBerry|Opera Mini|IEMobile/i.test(ua)) return 'mobile';
  return 'ordinateur';
}

function idVisiteur() {
  try {
    let id = localStorage.getItem(CLE_VISITEUR);
    if (!id) {
      id = (crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`);
      localStorage.setItem(CLE_VISITEUR, id);
    }
    return id;
  } catch { return null; }
}

function contexte() {
  if (typeof window === 'undefined') return null;
  const ua = navigator.userAgent || '';
  if (estRobot(ua) || window.location.pathname.startsWith('/store')) return null;
  const visiteur = idVisiteur();
  if (!visiteur) return null;
  return { visiteur, source: sourceVisite(window.location.search, document.referrer, ua), appareil: typeAppareil(ua) };
}

/* Tant que la colonne « appareil » n'existe pas encore en base (visites.sql
   pas relancé), l'insertion échoue : on renvoie alors la ligne sans elle,
   pour ne jamais perdre une visite. */
let sansAppareil = false;
function envoyer(ligne) {
  const l = sansAppareil ? { ...ligne, appareil: undefined } : ligne;
  try {
    supabase.from('shop_visites').insert(l).then(({ error } = {}) => {
      if (error && !sansAppareil && /appareil/i.test(error.message || '')) {
        sansAppareil = true;
        supabase.from('shop_visites').insert({ ...ligne, appareil: undefined }).then(() => {}, () => {});
      }
    }, () => {});
  } catch { /* table absente */ }
}

/** Une seule fois par onglet, par jour et par clé (évite de compter chaque rechargement). */
function premiereFois(cle) {
  const k = `victoury_${cle}_${jourLocal()}`;
  try {
    if (sessionStorage.getItem(k)) return false;
    sessionStorage.setItem(k, '1');
    return true;
  } catch { return false; }
}

/* ── Une vraie visite, pas un préchargement ──
 * Instagram / Facebook (et Chrome) chargent souvent la page d'une pub EN
 * AVANCE, onglet caché, avant tout clic : le code tournait et comptait une
 * « session » pour quelqu'un qui n'a jamais vu le site (31 000 sessions pour
 * 32 commandes). On ne compte désormais qu'une page réellement affichée
 * pendant au moins 2,5 s, ou dès le premier geste (toucher, défilement). */
const DELAI_VISIBLE_MS = 2500;
function quandVraimentVue(cb) {
  if (typeof document === 'undefined') return;
  let fait = false, minuteur = null;
  const gestes = ['pointerdown', 'touchstart', 'scroll', 'keydown'];
  const nettoyer = () => {
    clearTimeout(minuteur);
    document.removeEventListener('visibilitychange', surVisibilite);
    document.removeEventListener('prerenderingchange', surVisibilite);
    gestes.forEach(g => window.removeEventListener(g, surGeste, true));
  };
  const valider = () => { if (fait) return; fait = true; nettoyer(); cb(); };
  const visible = () => document.visibilityState === 'visible' && !document.prerendering;
  function surVisibilite() {
    clearTimeout(minuteur);
    if (visible()) minuteur = setTimeout(valider, DELAI_VISIBLE_MS);
  }
  function surGeste() { if (visible()) valider(); }
  document.addEventListener('visibilitychange', surVisibilite);
  document.addEventListener('prerenderingchange', surVisibilite);
  gestes.forEach(g => window.addEventListener(g, surGeste, { capture: true, passive: true }));
  surVisibilite();
}

/** Une visite par onglet et par jour (les changements de page ne comptent pas). */
export function enregistrerVisite() {
  const c = contexte();
  if (!c) return;
  const page = window.location.pathname.slice(0, 200);
  quandVraimentVue(() => {
    if (!premiereFois('visite')) return;
    envoyer({ visiteur: c.visiteur, type: 'visite', source: c.source, appareil: c.appareil, page });
  });
}

/** Un ajout au panier (nom du produit pour le classement des produits). */
export function enregistrerAjoutPanier(nomProduit) {
  const c = contexte();
  // Un même produit cliqué plusieurs fois dans l'onglet ne compte qu'une fois.
  if (!c || !premiereFois(`panier_${String(nomProduit || '').slice(0, 60)}`)) return;
  envoyer({ visiteur: c.visiteur, type: 'panier', source: c.source, appareil: c.appareil, produit: String(nomProduit || '').slice(0, 200) || null });
}

/** Fiche produit vue (une fois par produit et par onglet) — 2ᵉ étape de l'entonnoir. */
export function enregistrerVueProduit(nomProduit) {
  const c = contexte();
  if (!c || !premiereFois(`produit_${String(nomProduit || '').slice(0, 60)}`)) return;
  envoyer({ visiteur: c.visiteur, type: 'produit', source: c.source, appareil: c.appareil, produit: String(nomProduit || '').slice(0, 200) || null });
}

/** Formulaire de commande ouvert (une fois par onglet) — 4ᵉ étape de l'entonnoir. */
export function enregistrerDebutCommande() {
  const c = contexte();
  if (!c || !premiereFois('checkout')) return;
  envoyer({ visiteur: c.visiteur, type: 'checkout', source: c.source, appareil: c.appareil, page: window.location.pathname.slice(0, 200) });
}

/** Ce qui se passe DANS le formulaire de commande (une fois par détail et par
    onglet) : « champ:telephone » (case remplie), « envoi » (bouton cliqué),
    « manque:telephone,adresse » (refusé : cases vides/invalides),
    « erreur:… » (refusé par le serveur). Sert à voir où les gens abandonnent. */
export function enregistrerEtapeFormulaire(detail) {
  const c = contexte();
  const d = String(detail || '').slice(0, 120);
  if (!c || !d || !premiereFois(`form_${d.slice(0, 60)}`)) return;
  envoyer({ visiteur: c.visiteur, type: 'formulaire', source: c.source, appareil: c.appareil, produit: d });
}
