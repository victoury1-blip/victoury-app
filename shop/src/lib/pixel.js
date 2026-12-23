/* Meta Pixel — ce que la publicité apprend de la boutique.
 *
 * Deux voies, comme chez tout annonceur sérieux : le pixel du NAVIGATEUR
 * (rapide, mais bloqué par les bloqueurs de pub et Safari) et l'API de
 * Conversions côté SERVEUR (fiable, jamais bloquée). Les deux envoient le même
 * `event_id` pour le même achat : Meta déduplique et ne compte la vente
 * qu'une fois.
 *
 * Le jeton d'accès à l'API de Conversions n'apparaît NULLE PART ici : il vit
 * en variable d'environnement sur le serveur (voir api/meta-capi.js), jamais
 * dans le code envoyé au navigateur ni dans la base de données publique.
 */

let charge = false;

/** Empreinte SHA-256 en minuscules, telle que Meta l'attend pour l'API de Conversions. */
export async function sha256(valeur) {
  const data = new TextEncoder().encode(String(valeur));
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Numéro au format international sans « + », seule forme acceptée par Meta. */
export function telephonePourMeta(tel) {
  const s = String(tel || '').replace(/[\s\-.()]/g, '');
  if (!s) return '';
  if (s.startsWith('0')) return '212' + s.slice(1);
  return s.replace(/^\+/, '');
}

/** Identifiant d'évènement — le même côté navigateur et côté serveur, pour dédupliquer. */
export function idEvenement(prefixe) {
  return `${prefixe}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Cookies `_fbp`/`_fbc` posés par le pixel navigateur — à joindre TELS QUELS
 *  (non hachés) à l'API de Conversions : c'est ce qui relie l'évènement serveur
 *  à la session publicitaire précise (clic, campagne) plutôt qu'au seul
 *  téléphone. Meta les note comme le signal de correspondance le plus fort
 *  après l'e-mail. */
/** Cookie `_ttp` posé par le pixel TikTok — équivalent de _fbp pour Meta : à
 *  joindre tel quel (non haché) pour relier l'évènement serveur à la session
 *  publicitaire précise plutôt qu'au seul téléphone. */
export function cookieTtpPourTikTok() {
  if (typeof document === 'undefined') return {};
  const m = document.cookie.match(/(?:^|; )_ttp=([^;]*)/);
  const ttclid = ttclidTikTok();
  return { ...(m ? { ttp: decodeURIComponent(m[1]) } : {}), ...(ttclid ? { ttclid } : {}) };
}

/* `ttclid` : l'identifiant du clic sur la pub TikTok, ajouté à l'URL
 * d'arrivée. C'est LE signal qui relie un évènement à la pub cliquée — il
 * n'était jamais transmis, d'où la note EMQ 31 sur ViewContent/AddToCart/
 * InitiateCheckout. Gardé 7 jours (la cliente peut commander plus tard). */
const CLE_TTCLID = 'victoury_ttclid';
export function ttclidTikTok() {
  if (typeof window === 'undefined') return '';
  try {
    const p = new URLSearchParams(window.location.search).get('ttclid');
    if (p) { localStorage.setItem(CLE_TTCLID, JSON.stringify({ v: p, t: Date.now() })); return p; }
    const s = JSON.parse(localStorage.getItem(CLE_TTCLID) || 'null');
    if (s?.v && Date.now() - s.t < 7 * 864e5) return s.v;
  } catch { /* stockage indisponible */ }
  return '';
}

/** external_id haché : le même identifiant de visiteur pour tout le parcours
 *  (fiche produit → panier → commande), pour que TikTok relie les étapes. */
async function externalIdTikTok() {
  try {
    const id = localStorage.getItem('victoury_visiteur');
    return id ? await sha256(id) : '';
  } catch { return ''; }
}

export function cookiesFbPourMeta() {
  if (typeof document === 'undefined') return {};
  const lire = (nom) => {
    const m = document.cookie.match(new RegExp(`(?:^|; )${nom}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : undefined;
  };
  const fbp = lire('_fbp');
  // Reconstruit `fbc` nous-mêmes à partir du `fbclid` de l'URL, au format
  // documenté par Meta (fb.1.<horodatage>.<fbclid>), plutôt que de ne
  // compter que sur le cookie `_fbc` posé par le pixel navigateur : Meta
  // signale (Gestionnaire d'évènements → Diagnostics) recevoir parfois une
  // valeur fbclid altérée (mise en minuscules/tronquée) dans ce cookie — un
  // fbclid pris tel quel, frais, dans l'URL de la visite en cours évite ce
  // problème. Le cookie reste le repli si l'URL n'a pas (ou plus) fbclid
  // (page suivante de la navigation, après le clic initial).
  let fbc;
  try {
    const fbclid = new URLSearchParams(window.location.search).get('fbclid');
    if (fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`;
  } catch { /* URL illisible */ }
  if (!fbc) fbc = lire('_fbc');
  // Dernier repli : le clic mémorisé à l'arrivée (memoriserFbclid). Le pixel
  // se charge après la page ; si la cliente a déjà changé de page entre-temps,
  // le fbclid n'était plus dans l'URL et le cookie _fbc n'était jamais posé —
  // Meta ne recevait le clic que pour 80 % des achats.
  if (!fbc) fbc = fbcMemorise();
  const out = {};
  if (fbp) out.fbp = fbp;
  if (fbc) out.fbc = fbc;
  return out;
}

const CLE_FBC = 'victoury_fbc';
const DUREE_FBC = 90 * 24 * 3600 * 1000; // durée de vie d'un _fbc chez Meta

/** À l'arrivée sur le site (avant toute navigation) : garde le clic publicitaire
    (fbclid) pour les pages suivantes et les visites des 90 jours suivants. */
export function memoriserFbclid() {
  try {
    const fbclid = new URLSearchParams(window.location.search).get('fbclid');
    if (!fbclid) return;
    localStorage.setItem(CLE_FBC, JSON.stringify({ v: `fb.1.${Date.now()}.${fbclid}`, at: Date.now() }));
  } catch { /* stockage indisponible */ }
}

function fbcMemorise() {
  try {
    const m = JSON.parse(localStorage.getItem(CLE_FBC) || 'null');
    return m?.v && Date.now() - (m.at || 0) < DUREE_FBC ? m.v : undefined;
  } catch { return undefined; }
}

/** Identifiant client partagé avec l'API de Conversions (Commander.jsx) et
    l'application : SHA-256 de « victoury:<téléphone international> ». */
export const idClientMeta = (telephone) => sha256(`victoury:${telephonePourMeta(telephone)}`);

/** Données de correspondance avancée à partir de la fiche gardée sur
    l'appareil d'une cliente qui a déjà commandé (victoury_client_info). Le
    pixel hache lui-même ces valeurs. */
export function clientConnuPourPixel() {
  try {
    const c = JSON.parse(localStorage.getItem('victoury_client_info') || 'null');
    if (!c?.telephone) return null;
    const [prenom, ...reste] = String(c.nom || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    return {
      ph: telephonePourMeta(c.telephone),
      ...(prenom ? { fn: prenom } : {}),
      ...(reste.length ? { ln: reste.join(' ') } : {}),
      ...(c.ville ? { ct: String(c.ville).trim().toLowerCase().replace(/\s+/g, '') } : {}),
      country: 'ma',
    };
  } catch { return null; }
}

/* Charge le pixel du navigateur une seule fois. Le code injecté est le
   boilerplate officiel de Meta — rien d'autre n'y transite. */
export function chargerPixel(pixelId) {
  if (charge || !pixelId || typeof window === 'undefined') return;
  charge = true;
  /* eslint-disable */
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
  document,'script','https://connect.facebook.net/en_US/fbevents.js');
  /* eslint-enable */
  // Cliente déjà venue commander : reconnue dès la première page (PageView,
  // Vue du contenu, Ajout au panier…), pas seulement à l'achat.
  const connu = clientConnuPourPixel();
  window.fbq('init', pixelId, connu || undefined);
  window.fbq('track', 'PageView');
  if (connu) {
    idClientMeta(connu.ph).then(external_id => window.fbq('init', pixelId, { ...connu, external_id })).catch(() => {});
  }
}

/** Émet un évènement côté navigateur, sans effet si le pixel n'est pas chargé. */
export function trackPixel(nom, donnees, eventID) {
  if (typeof window === 'undefined' || !window.fbq) return;
  window.fbq('track', nom, donnees || {}, eventID ? { eventID } : undefined);
}

/* Correspondance avancée (Advanced Matching) : réinitialiser le pixel avec
 * l'e-mail/téléphone du client, DÈS QU'ON LES CONNAÎT (à la validation, pas
 * au chargement de la page où ils sont encore vides), fait que TOUS les
 * évènements suivants du pixel navigateur (pas seulement celui de l'API de
 * Conversions côté serveur) portent ces identifiants. Le pixel le hache
 * lui-même côté navigateur — on lui passe la valeur en clair, jamais
 * autrement. Sans effet si le pixel n'est pas chargé. */
export async function correspondanceAvancee(pixelId, { email, telephone } = {}) {
  if (typeof window === 'undefined' || !window.fbq || !pixelId) return;
  const donnees = { country: 'ma' };
  if (email) donnees.em = email.trim().toLowerCase();
  if (telephone) {
    donnees.ph = telephonePourMeta(telephone);
    // Même identifiant client que l'API de Conversions : sans lui, les achats
    // vus par le pixel (et le relais de Meta) n'avaient pas d'ID externe.
    try { donnees.external_id = await idClientMeta(telephone); } catch { /* crypto indisponible */ }
  }
  if (!donnees.em && !donnees.ph) return;
  window.fbq('init', pixelId, donnees);
}

/* Relais serveur (API de Conversions) — le jeton reste côté serveur, dans une
 * variable d'environnement Vercel (voir api/meta-capi.js). L'identifiant du
 * pixel n'est pas un secret : c'est la même valeur que le pixel du navigateur
 * expose déjà à quiconque ouvre les outils de développement. */
export async function envoyerCAPI(pixelId, evenements, testCode) {
  try {
    await fetch('/api/meta-capi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pixelId, events: evenements, testCode: testCode || undefined }),
    });
  } catch { /* la publicité continue d'apprendre par le seul pixel navigateur */ }
}

/* TikTok Pixel — même logique que Meta : chargé une seule fois avec le
   boilerplate officiel TikTok, un `ttq.track` par évènement standard
   (ViewContent, AddToCart, InitiateCheckout, CompletePayment). Aucune API
   de conversions serveur ici — le pixel navigateur seul, comme Clarity. */
let ttqCharge = false;
export function chargerTikTokPixel(pixelId) {
  if (ttqCharge || !pixelId || typeof window === 'undefined') return;
  ttqCharge = true;
  /* eslint-disable */
  !function (w, d, t) {
    w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<e.methods.length;n++)ttq.setAndDefer(e,e.methods[n]);return e},ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=i,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=document.createElement("script");n.type="text/javascript",n.async=!0,n.src=i+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};
    // autoConfig:false — sans ça, TikTok scanne la page tout seul pour
    // deviner les données produit (Automatic Advanced Matching) et plante
    // (TypeError sur une page qu'il ne sait pas lire, comme /commander).
    // On envoie déjà chaque évènement à la main (trackTikTok), ce scan
    // automatique ne sert à rien ici.
    ttq.load(pixelId, { autoConfig: false });
    ttq.page();
  }(window, document, 'ttq');
  // Identifiant du visiteur (haché) pour relier toutes les étapes, puis les
  // évènements émis avant le chargement.
  externalIdTikTok().then(external_id => {
    if (external_id) try { window.ttq.identify({ external_id }); } catch { /* ignore */ }
  }).finally(() => {
    while (fileTikTok.length) {
      const args = fileTikTok.shift();
      try { window.ttq.track(...args.filter(a => a !== undefined)); } catch { /* ignore */ }
    }
  });
  /* eslint-enable */
}

/** Émet un évènement navigateur TikTok. Le pixel est chargé après la page
 *  (performance) : un évènement émis avant (ViewContent dès l'arrivée sur la
 *  fiche) était PERDU — TikTok ne recevait alors que le relais serveur. Il
 *  est désormais mis en attente et envoyé dès que le pixel est prêt.
 *  `eventId` : le même que le relais serveur, pour que TikTok ne compte
 *  l'évènement qu'une fois (déduplication). */
const fileTikTok = [];
export function trackTikTok(nom, donnees, eventId) {
  if (typeof window === 'undefined') return;
  const args = [nom, donnees || {}, eventId ? { event_id: eventId } : undefined];
  if (!window.ttq) { fileTikTok.push(args); return; }
  window.ttq.track(...args.filter(a => a !== undefined));
}

/* Relais serveur (Events API) — même principe que envoyerCAPI pour Meta : le
 * jeton reste côté serveur (TIKTOK_ACCESS_TOKEN sur Vercel), voir
 * api/tiktok-capi.js. Le pixel navigateur peut planter à l'initialisation
 * selon la page (constaté sur /commander) sans que ça n'affecte ce relais. */
export async function envoyerTikTokCAPI(pixelId, evenements, testCode) {
  try {
    // Signaux communs ajoutés à chaque évènement : ttclid, cookie _ttp et
    // external_id du visiteur (ceux fournis par l'appelant restent prioritaires).
    const external_id = await externalIdTikTok();
    const base = { ...cookieTtpPourTikTok(), ...(external_id ? { external_id } : {}) };
    evenements = evenements.map(e => ({ ...e, user: { ...base, ...(e.user || {}) } }));
    await fetch('/api/tiktok-capi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pixelId, events: evenements, testCode: testCode || undefined }),
    });
  } catch { /* la publicité continue d'apprendre par le seul pixel navigateur, s'il a pu se charger */ }
}

/* Microsoft Clarity — chargé une seule fois, avec le boilerplate officiel.
   Contrairement à Meta, aucun jeton n'est jamais impliqué côté navigateur :
   l'identifiant de projet n'a rien d'un secret. */
let clarityCharge = false;
export function chargerClarity(projectId) {
  if (clarityCharge || !projectId || typeof window === 'undefined') return;
  clarityCharge = true;
  /* eslint-disable */
  (function(c,l,a,r,i,t,y){
    c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
    t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
    y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
  })(window, document, "clarity", "script", projectId);
  /* eslint-enable */
}

/* Google Analytics 4 — répond à « les visiteurs viennent d'où ? » (Instagram,
 * Facebook, TikTok, direct…) sans code supplémentaire : gtag.js lit tout seul
 * les paramètres utm_source/utm_medium/utm_campaign déjà présents sur les
 * liens que les campagnes Meta/TikTok ajoutent elles-mêmes (voir
 * "Paramètres d'URL" dans chaque gestionnaire de publicités), et retombe sur
 * le Referer HTTP quand un lien n'en a pas (visite directe, partage manuel).
 * Boilerplate officiel Google — rien d'autre n'y transite. */
let ga4Charge = false;
export function chargerGA4(measurementId) {
  if (ga4Charge || !measurementId || typeof window === 'undefined') return;
  ga4Charge = true;
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  // send_page_view: false — la boutique est une SPA (React Router), pas des
  // rechargements de page. C'est trackGA4('page_view', ...) qui s'en charge,
  // à chaque changement de route, sinon gtag ne comptabiliserait que le tout
  // premier écran visité et jamais la navigation qui suit.
  window.gtag('config', measurementId, { send_page_view: false });
  // Chargé après coup (au premier geste, voir App.jsx) : la page affichée
  // à ce moment n'a pas encore été comptée — trackGA4 ne fait rien tant
  // que gtag n'existe pas.
  window.gtag('event', 'page_view', { page_path: window.location.pathname, page_location: window.location.href });
}

/** Émet un évènement GA4, sans effet si le script n'est pas chargé. */
export function trackGA4(nom, parametres) {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  window.gtag('event', nom, parametres || {});
}
