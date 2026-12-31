import React, { useCallback, useEffect, useState, Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { enregistrerVisite, enregistrerAjoutPanier } from './lib/visites';
import { X } from 'lucide-react';
import AnnonceBar from './components/AnnonceBar';
import Header from './components/Header';
import Footer from './components/Footer';
import TiroirPanier from './components/TiroirPanier';
import WhatsAppBulle from './components/WhatsAppBulle';
import BulleCustom from './components/BulleCustom';
import ExitIntentModal from './components/ExitIntentModal';
import VoeuxNouvelAn from './components/VoeuxNouvelAn';
import ErrorBoundary from './components/ErrorBoundary';
import { page } from './lib/chargementPage';
import { REGLAGES_DEFAUT, PIXEL_DEFAUT, THEME_DEFAUT, CLARITY_DEFAUT, TIKTOK_DEFAUT, GA4_DEFAUT } from './lib/catalogDefaults';

/* Un visiteur qui atterrit sur l'accueil (le cas des clics publicitaires)
   n'a jamais besoin du code de la caisse, des fiches produit ou — surtout —
   des 15 pages de l'administration : tout ça partait pourtant dans le même
   fichier JS que la page d'accueil doit télécharger et parser avant même de
   s'afficher. Chargées à la demande, elles ne pèsent plus sur ce premier
   chargement.
   Accueil elle-même est désormais du lot : elle importe catalog.js, qui
   importe le client Supabase (~220 Ko) — un import statique ici forçait ce
   client entier à être téléchargé, parsé ET EXÉCUTÉ avant le tout premier
   rendu React, même pour un visiteur qui n'ouvre jamais /store. Les
   constantes par défaut ci-dessus viennent de catalogDefaults.js, qui lui
   n'importe PAS Supabase, pour que ce fichier-ci reste léger. */
const Accueil = page(() => import('./pages/Accueil'));
const Collection = page(() => import('./pages/Collection'));
const Produit = page(() => import('./pages/Produit'));
const Favoris = page(() => import('./pages/Favoris'));
const Commander = page(() => import('./pages/Commander'));
const Merci = page(() => import('./pages/Merci'));
const PageStatique = page(() => import('./pages/PageStatique'));
const SlugRouter = page(() => import('./pages/SlugRouter'));
const AdminAuth = page(() => import('./store/AdminAuth'));
const AdminLayout = page(() => import('./store/AdminLayout'));
const Dashboard = page(() => import('./store/Dashboard'));
const ProduitsListe = page(() => import('./store/ProduitsListe'));
const ProduitForm = page(() => import('./store/ProduitForm'));
const LandingPagesListe = page(() => import('./store/LandingPagesListe'));
const LandingPageForm = page(() => import('./store/LandingPageForm'));
const CollectionsListe = page(() => import('./store/CollectionsListe'));
const MediaListe = page(() => import('./store/MediaListe'));
const ImportWoo = page(() => import('./store/ImportWoo'));
const AvisListe = page(() => import('./store/AvisListe'));
const AvisProduitsListe = page(() => import('./store/AvisProduitsListe'));
const PagesListe = page(() => import('./store/PagesListe'));
const CodesPromo = page(() => import('./store/CodesPromo'));
const MetaPixel = page(() => import('./store/MetaPixel'));
const EditTheme = page(() => import('./store/EditTheme'));
const CommandesListe = page(() => import('./store/CommandesListe'));
const PaniersAbandonnesListe = page(() => import('./store/PaniersAbandonnesListe'));
const Bloques = page(() => import('./store/Bloques'));
const Reservations = page(() => import('./store/Reservations'));
const ClientsFideles = page(() => import('./store/ClientsFideles'));
const MicrosoftClarity = page(() => import('./store/MicrosoftClarity'));
const TikTokPixel = page(() => import('./store/TikTokPixel'));
const GoogleAnalytics = page(() => import('./store/GoogleAnalytics'));
const RemisesListe = page(() => import('./store/RemisesListe'));
const Reglages = page(() => import('./store/Reglages'));

/* Fichiers de l'administration récupérés en arrière-plan dès qu'elle s'ouvre
   (voir src/lib/chargementPage.js) : chaque clic du menu s'affiche aussitôt. */
const PAGES_ADMIN = [Dashboard, ProduitsListe, ProduitForm, LandingPagesListe, LandingPageForm, CollectionsListe,
  MediaListe, ImportWoo, AvisListe, AvisProduitsListe, PagesListe, CodesPromo, MetaPixel, EditTheme, CommandesListe,
  PaniersAbandonnesListe, Bloques, Reservations, ClientsFideles, MicrosoftClarity, TikTokPixel, GoogleAnalytics, RemisesListe, Reglages];
const prechargerAdmin = () => PAGES_ADMIN.forEach(P => P.precharger());
import { lirePanier, ecrirePanier, ajouter, changerQuantite, retirer, vider } from './lib/panier';
import { nbArticles } from './lib/pricing';
import { chargerPixel, trackPixel, chargerClarity, chargerTikTokPixel, trackTikTok, chargerGA4, trackGA4, envoyerTikTokCAPI, cookieTtpPourTikTok, idEvenement } from './lib/pixel';
import { LangProvider } from './lib/i18n';
import { PrecommandesContexte } from './lib/precommandesContexte';

const AUCUNE_PRECOMMANDE = {};
import { capturerCodeUrl, lireCodeAuto, oublierCodeAuto } from './lib/promoAuto';

/* React Router ne remet PAS le défilement en haut tout seul en changeant de
   page — la fiche produit s'en charge elle-même (window.scrollTo dans son
   propre effet), mais les autres pages arrivaient avec le défilement du
   trajet précédent : la caisse pouvait s'ouvrir au milieu du formulaire,
   sans le titre ni le premier champ visibles. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

/* L'habillage de la vitrine — bandeau, en-tête, panier, pied de page — ne
   doit jamais apparaître sur l'administration : elle a sa propre mise en
   page, et un visiteur n'y passe jamais. La route décide seule laquelle
   des deux applications elle sert. */
// Les VRAIS réglages (couleur du bandeau, photo du hero…) mettent un
// aller-retour Supabase à arriver — entre-temps, l'état initial ci-dessous
// s'affichait tel quel : bandeau blanc, photo par défaut, pendant une
// seconde à chaque rafraîchissement, avant que le bon réglage n'écrase tout
// d'un coup. Une copie du dernier chargement réussi, gardée en localStorage
// (même schéma que les autres réglages du site), permet au tout premier
// rendu de déjà porter les bonnes couleurs — Supabase ne fait plus ensuite
// que confirmer ou corriger, sans "flash" visible.
const CACHE_REGLAGES = 'shop_reglages_cache';
function reglagesInitiaux() {
  const defaut = { ...REGLAGES_DEFAUT, pixel: PIXEL_DEFAUT, theme: THEME_DEFAUT, clarity: CLARITY_DEFAUT, tiktok: TIKTOK_DEFAUT, ga4: GA4_DEFAUT };
  try {
    const brut = localStorage.getItem(CACHE_REGLAGES);
    return brut ? { ...defaut, ...JSON.parse(brut) } : defaut;
  } catch { return defaut; }
}

// Même principe pour les collections : sans cache, la barre de catégories de
// l'en-tête (sticky, tout en haut) était absente au premier rendu puis
// apparaissait d'un coup une fois Supabase répondu — poussant TOUT le reste
// de la page (hero compris) vers le bas d'autant, la plus grande contribution
// possible à un décalage de mise en page (CLS) puisqu'elle touche l'élément
// le plus haut de la page.
const CACHE_COLLECTIONS = 'shop_collections_cache';
function collectionsInitiales() {
  try {
    const brut = localStorage.getItem(CACHE_COLLECTIONS);
    return brut ? JSON.parse(brut) : [];
  } catch { return []; }
}

function Vitrine() {
  const { pathname, search } = useLocation();
  // Code reçu par le lien d'une pub : annoncé dès l'arrivée, sinon le client
  // ne voit la remise qu'au moment de payer et peut repartir avant.
  const [promoLien, setPromoLien] = useState(null);
  useEffect(() => {
    capturerCodeUrl(search);
    const code = lireCodeAuto();
    if (!code) { setPromoLien(null); return; }
    import('./lib/catalog').then(m => m.verifierPromo(code, 100000)).then(p => {
      if (!p) { oublierCodeAuto(); setPromoLien(null); return; }
      setPromoLien(p);
    }).catch(() => {});
  }, [search]);
  const [collections, setCollections] = useState(collectionsInitiales);
  const [reglages, setReglages] = useState(reglagesInitiaux);
  const [lignes, setLignes] = useState(lirePanier);
  const [panierOuvert, setPanierOuvert] = useState(false);
  // "Acheter maintenant" (Produit.jsx) : le même Commander, dans une fenêtre
  // par-dessus la fiche produit plutôt qu'une navigation vers /commander —
  // le client reste sur la même page, rien à recharger, le clic depuis une
  // pub ne perd jamais son contexte. La validation d'une commande, elle,
  // navigue quand même vers /merci/:id (dans Commander.jsx) : cette
  // confirmation-là mérite sa propre page.
  const [achatRapideOuvert, setAchatRapideOuvert] = useState(false);
  // Commander navigue vers /merci/:id tout seul une fois la commande validée
  // (voir Commander.jsx) — sans ça, la fenêtre resterait ouverte par-dessus
  // la page de confirmation au lieu de la laisser s'afficher.
  useEffect(() => { if (pathname.startsWith('/merci/')) setAchatRapideOuvert(false); }, [pathname]);
  const [exitIntentOuvert, setExitIntentOuvert] = useState(false);
  // Une landing page (produit "non listé", voir LandingVente.jsx) masque le
  // bandeau d'annonce, l'en-tête ET le pied de page du site — un visiteur
  // venu d'une pub pour UN SEUL article ne doit pas pouvoir s'évader vers le
  // reste du catalogue via le menu ; rien ne doit détourner du scroll vers
  // l'achat. Remis à "visible" à CHAQUE changement d'adresse, avant que la
  // page suivante ne décide si elle est elle-même une landing page — sans
  // ce reset, l'en-tête resterait caché en quittant une landing page pour
  // une page normale.
  const [chromeVisible, setChromeVisible] = useState(true);
  useEffect(() => { setChromeVisible(true); }, [pathname]);
  const onLandingDetectee = useCallback((estLanding) => setChromeVisible(!estLanding), []);
  // Sur une première visite (jamais de cache local — exactement le cas d'un
  // clic sur une pub), collections ET reglages démarrent vides : les
  // colonnes "Collections"/"Mentions légales" du pied de page n'existaient
  // tout simplement pas au premier rendu, puis apparaissaient d'un coup une
  // fois Supabase répondu — le plus gros décalage de mise en page (CLS)
  // relevé sur les pages catégorie, où le pied de page est proche du haut.
  // Tant que ce n'est pas prêt, le Footer garde une hauteur de secours au
  // lieu d'ajouter/retirer ces colonnes.
  // Déjà "prêt" si un cache existait dès ce premier rendu (visite pas
  // vraiment "première") — seule une vraie première visite, sans rien en
  // localStorage, doit passer par l'état de secours du Footer.
  const [pretFooter, setPretFooter] = useState(() => {
    try { return !!localStorage.getItem(CACHE_COLLECTIONS) && !!localStorage.getItem(CACHE_REGLAGES); } catch { return false; }
  });

  useEffect(() => {
    // Import dynamique : charge catalog.js (et le client Supabase qu'il tire
    // avec lui) dans son propre chunk, téléchargé et exécuté APRÈS ce
    // premier rendu plutôt que bloquant avant lui — un import statique en
    // haut de ce fichier aurait eu le même effet qu'importer Accueil
    // statiquement, l'un des deux suffisant à retarder le tout premier rendu.
    import('./lib/catalog').then(({ chargerCollectionsVisibles, chargerReglages }) => {
      const c1 = chargerCollectionsVisibles().then(c => {
        setCollections(c);
        try { localStorage.setItem(CACHE_COLLECTIONS, JSON.stringify(c)); } catch {}
      }).catch(() => {});
      const c2 = chargerReglages().then(r => {
        setReglages(r);
        try { localStorage.setItem(CACHE_REGLAGES, JSON.stringify(r)); } catch {}
      }).catch(() => {});
      Promise.all([c1, c2]).then(() => setPretFooter(true));
    });
  }, []);

  // Popup "avant de partir" — n'intercepte QUE le bouton/geste retour du
  // téléphone ou du navigateur (le "X" propre au navigateur intégré
  // Instagram/TikTok appartient à leur application, aucun site ne peut
  // l'intercepter). Une entrée d'historique "sentinelle" est ajoutée une
  // seule fois par visite (après un court délai, pour ne jamais capter le
  // tout premier retour d'une navigation normale entre deux pages) : le
  // "retour" suivant la consomme sans changer de page, ce qui donne
  // l'occasion d'afficher le popup au lieu de quitter directement — une
  // seule fois par visite (sessionStorage), pour ne jamais devenir un piège
  // qui empêche vraiment de repartir.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const CLE = 'victoury_exit_intent_vu';
    let armee = false;
    try { if (sessionStorage.getItem(CLE)) return; } catch { return; }
    const delai = setTimeout(() => {
      window.history.pushState({ sentinelleSortie: true }, '', window.location.href);
      armee = true;
    }, 4000);
    const surRetour = () => {
      if (!armee) return;
      try {
        if (sessionStorage.getItem(CLE)) return;
        sessionStorage.setItem(CLE, '1');
      } catch { /* navigation privée : tant pis, une seule tentative suffit */ }
      window.history.pushState({ sentinelleSortie: true }, '', window.location.href);
      setExitIntentOuvert(true);
    };
    window.addEventListener('popstate', surRetour);
    return () => { clearTimeout(delai); window.removeEventListener('popstate', surRetour); };
  }, []);

  // Le preconnect vers Supabase est maintenant dans index.html (voir
  // %VITE_SUPABASE_URL%) : la connexion s'ouvre avant même le téléchargement
  // du bundle JS, au lieu d'attendre ce useEffect qui n'arrivait qu'après —
  // trop tard pour gagner l'aller-retour DNS+TLS visé.

  // Le pixel se charge une fois, dès que son réglage arrive — jamais avant,
  // pour ne jamais l'activer avec un identifiant vide ou périmé.
  //
  // Les quatre scripts tiers (Meta, Clarity, TikTok, GA4) sont différés d'un
  // cran : PageSpeed a montré que gtag.js SEUL pèse 167 Kio, et qu'ajouté aux
  // trois autres, ils se mettent tous à télécharger EN MÊME TEMPS que
  // l'image du produit — sur le réseau lent d'un navigateur intégré
  // (Instagram/TikTok, exactement le cas d'un clic sur une pub), ils lui
  // volaient de la bande passante et retardaient de plusieurs secondes le
  // Largest Contentful Paint, la mesure qui compte le plus pour la première
  // impression. `requestIdleCallback` les repousse après que le navigateur
  // ait fini le travail plus urgent (afficher la page).
  //
  // `requestIdleCallback` s'est révélé pas fiable pour ça : le navigateur ne
  // le déclenche que quand il se croit "inactif", et avec une extension de
  // diagnostic ouverte (Meta/TikTok Pixel Helper) ou simplement un onglet
  // resté actif à faire autre chose, il pouvait ne jamais se déclencher dans
  // un délai raisonnable — le pixel restait alors introuvable même après
  // avoir attendu, ce qui perdait pour de bon l'évènement InitiateCheckout
  // (déclenché dès l'arrivée sur /commander, AVANT que le pixel ait fini de
  // charger). L'évènement "load" de la fenêtre, lui, se déclenche TOUJOURS,
  // une seule fois, dès que la page a fini de charger ses ressources — aussi
  // tard que voulu pour ne jamais concurrencer le LCP, mais garanti.
  const differe = (fn) => {
    if (typeof window === 'undefined') return;
    if (document.readyState === 'complete') fn();
    else window.addEventListener('load', fn, { once: true });
  };

  /* Google Analytics et Clarity : outils de mesure pour nous, rien que la
     cliente ne voie. PageSpeed les mesurait à ~800 ms de calcul (574 + 224)
     en plein chargement sur un téléphone moyen — autant de retard pour la
     photo principale. Chargés seulement au premier geste (doigt, défilement,
     clavier) ou 5 s après la page au plus tard. Le pixel Meta, lui, reste
     chargé comme avant : c'est lui qui compte les ventes des publicités. */
  const apresGeste = (fn) => {
    if (typeof window === 'undefined') return;
    let fait = false;
    const evenements = ['pointerdown', 'touchstart', 'scroll', 'keydown'];
    const lancer = () => {
      if (fait) return;
      fait = true;
      evenements.forEach(e => window.removeEventListener(e, lancer));
      // PAS pendant le geste lui-même : exécuter ~800 ms de scripts tiers au
      // moment précis où la cliente touche l'écran retardait la réponse à
      // ce toucher (Search Console : « INP dépasse 200 ms »). On laisse le
      // navigateur répondre d'abord, puis on charge quand il est libre.
      const plusTard = () => (window.requestIdleCallback
        ? window.requestIdleCallback(fn, { timeout: 4000 })
        : fn());
      setTimeout(plusTard, 2500);
    };
    evenements.forEach(e => window.addEventListener(e, lancer, { once: true, passive: true }));
    differe(() => setTimeout(lancer, 5000));
  };

  useEffect(() => {
    if (reglages.pixel?.enabled && reglages.pixel?.pixelId) differe(() => chargerPixel(reglages.pixel.pixelId));
  }, [reglages.pixel?.enabled, reglages.pixel?.pixelId]);

  useEffect(() => {
    if (reglages.clarity?.enabled && reglages.clarity?.projectId) apresGeste(() => chargerClarity(reglages.clarity.projectId));
  }, [reglages.clarity?.enabled, reglages.clarity?.projectId]);

  useEffect(() => {
    if (reglages.tiktok?.enabled && reglages.tiktok?.pixelId) differe(() => chargerTikTokPixel(reglages.tiktok.pixelId));
  }, [reglages.tiktok?.enabled, reglages.tiktok?.pixelId]);

  useEffect(() => {
    if (reglages.ga4?.enabled && reglages.ga4?.measurementId) apresGeste(() => chargerGA4(reglages.ga4.measurementId));
  }, [reglages.ga4?.enabled, reglages.ga4?.measurementId]);

  // Site en une seule page (SPA) : gtag ne voit jamais de rechargement, donc
  // jamais de "page_view" tout seul au-delà du tout premier écran — un
  // évènement à chaque changement de route pour que Google Analytics compte
  // la navigation interne comme de vraies pages vues (Accueil → Collection →
  // Produit…), pas une seule visite figée.
  useEffect(() => {
    trackGA4('page_view', { page_path: pathname, page_location: window.location.href });
    // Statistiques maison du tableau de bord : une visite par onglet et par jour.
    enregistrerVisite();
  }, [pathname]);

  // La couleur principale (texte, boutons, bordures actives) est une variable
  // CSS : la changer ici touche tout le site d'un coup, sans recompiler.
  useEffect(() => {
    const c = reglages.theme?.couleurTexte;
    if (c) document.documentElement.style.setProperty('--ink', c);
  }, [reglages.theme?.couleurTexte]);

  // Le favicon déposé dans l'administration remplace celui de la première
  // installation : sans cette mise à jour, l'onglet du navigateur garderait
  // pour toujours l'icône par défaut, quoi qu'on dépose dans /store/theme.
  useEffect(() => {
    const url = reglages.theme?.faviconUrl;
    if (!url) return;
    const lien = document.querySelector("link[rel='icon']") || document.createElement('link');
    lien.rel = 'icon';
    lien.href = url;
    document.head.appendChild(lien);
  }, [reglages.theme?.faviconUrl]);

  /* Le panier est partagé entre les onglets ouverts : commander depuis l'un
     après avoir ajouté depuis l'autre doit donner le même panier. */
  useEffect(() => {
    const relire = () => setLignes(lirePanier());
    window.addEventListener('storage', relire);
    window.addEventListener('panier:maj', relire);
    return () => {
      window.removeEventListener('storage', relire);
      window.removeEventListener('panier:maj', relire);
    };
  }, []);

  const onAjouter = useCallback((ligne, { ouvrirTiroir = true } = {}) => {
    setLignes(prev => { const s = ajouter(prev, ligne); ecrirePanier(s); return s; });
    // L'ajout automatique d'une landing page (LandingVente.jsx) n'a pas à
    // faire surgir le tiroir panier — le formulaire de commande est déjà
    // affiché en place dans la page, le tiroir ferait doublon par-dessus.
    if (ouvrirTiroir) setPanierOuvert(true);
    enregistrerAjoutPanier(ligne.name);
    trackPixel('AddToCart', {
      content_name: ligne.name, content_ids: [ligne.slug], content_type: 'product',
      value: ligne.price, currency: 'MAD',
    });
    const idAjout = idEvenement('addtocart');
    trackTikTok('AddToCart', {
      contents: [{ content_id: ligne.slug, content_type: 'product', content_name: ligne.name, price: ligne.price, quantity: 1 }],
      value: ligne.price, currency: 'MAD',
    }, idAjout);
    // Doublon serveur, même principe qu'InitiateCheckout/CompletePayment
    // (voir Commander.jsx) : sans lui, un ad-blocker ou un pixel navigateur
    // pas encore chargé au moment du clic laissait cet évènement invisible
    // à TikTok — c'est justement ce que le Gestionnaire de publicités
    // signalait comme "Add to cart : aucune activité récente".
    if (reglages?.tiktok?.enabled && reglages?.tiktok?.pixelId) {
      envoyerTikTokCAPI(reglages.tiktok.pixelId, [{
        event: 'AddToCart', event_time: Math.floor(Date.now() / 1000), event_id: idAjout,
        user: cookieTtpPourTikTok(),
        page: { url: window.location.href },
        properties: {
          contents: [{ content_id: ligne.slug, content_type: 'product', content_name: ligne.name, price: ligne.price, quantity: 1 }],
          value: ligne.price, currency: 'MAD',
        },
      }], reglages.tiktok.testCode).catch(() => {});
    }
    trackGA4('add_to_cart', {
      currency: 'MAD', value: ligne.price,
      items: [{ item_id: ligne.slug, item_name: ligne.name, price: ligne.price, quantity: 1 }],
    });
  }, [reglages.tiktok]);

  const onQuantite = useCallback((cle, qty) => setLignes(prev => { const s = changerQuantite(prev, cle, qty); ecrirePanier(s); return s; }), []);
  const onRetirer  = useCallback((cle) => setLignes(prev => { const s = retirer(prev, cle); ecrirePanier(s); return s; }), []);
  const onVider    = useCallback(() => { vider(); setLignes([]); }, []);
  // Une fonction fléchée recréée à chaque rendu de Vitrine (le panier change
  // à chaque ajout) invalidait la référence passée à Header — React.memo sur
  // Header ne servirait alors à rien, une nouvelle prop "différente" à
  // chaque fois annulant la mémoïsation.
  const ouvrirPanier = useCallback(() => setPanierOuvert(true), []);
  const fermerPanier = useCallback(() => setPanierOuvert(false), []);

  return (
    <LangProvider>
    <PrecommandesContexte.Provider value={reglages.precommandes || AUCUNE_PRECOMMANDE}>
    <div className="min-h-screen flex flex-col">
      <ScrollToTop />
      {chromeVisible && <AnnonceBar theme={reglages.theme} />}
      {chromeVisible && (
        <Header collections={collections} nbArticles={nbArticles(lignes)} logoUrl={reglages.theme?.logoUrl}
          logoPosition={reglages.theme?.logoPosition} logoHauteur={reglages.theme?.logoHauteur} onOuvrirPanier={ouvrirPanier} />
      )}
      {promoLien && (
        <div dir="rtl" className="bg-gradient-to-l from-red-600 via-rose-600 to-red-600 text-white text-center text-sm sm:text-base font-semibold px-4 py-2.5 shadow-md">
          🎁 عندك تخفيض خاص بيك:{' '}
          <span className="inline-block bg-white text-red-600 font-black px-2.5 py-0.5 rounded-full mx-1 animate-pulse">
            {Number(promoLien.value)}{promoLien.kind === 'percent' ? '%' : ' درهم'}
          </span>
          {' '}على الطلب ديالك، كيتطبق أوتوماتيكيا 🔥
        </div>
      )}

      {/* min-h : pendant le chargement (squelettes), le pied de page tenait
          dans le premier écran puis était repoussé vers le bas à l'arrivée des
          produits, puis des réglages — PageSpeed y relevait un décalage de mise
          en page (CLS) de 0,7. Le contenu occupe toujours au moins l'écran : le
          pied de page démarre hors de vue et ses déplacements ne se voient plus. */}
      <main className="flex-1 min-h-[100svh]">
        {/* Repli vide (pas de spinner) : ces pages sont déjà découpées en
            chunks séparés, et le temps de téléchargement d'un chunk une fois
            en cache est trop court pour justifier un état de chargement
            visible — seul le tout premier clic vers l'une d'elles l'attend
            une fraction de seconde. */}
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Accueil collections={collections} reglages={reglages} pret={pretFooter} />} />
            {/* Les adresses reprennent EXACTEMENT celles de l'ancienne boutique :
                une annonce en cours pointe dessus, et la changer l'arrêterait. */}
            <Route path="/product-category/:slug" element={<Collection theme={reglages.theme} remises={reglages.remises} />} />
            <Route path="/product-category/:slug/" element={<Collection theme={reglages.theme} remises={reglages.remises} />} />
            <Route path="/product/:slug" element={<Produit onAjouter={onAjouter} theme={reglages.theme} remises={reglages.remises} tiktok={reglages.tiktok} onAchatRapide={() => setAchatRapideOuvert(true)} lignes={lignes} reglages={reglages} onQuantite={onQuantite} onRetirer={onRetirer} onVider={onVider} onLandingDetectee={onLandingDetectee} />} />
            <Route path="/product/:slug/" element={<Produit onAjouter={onAjouter} theme={reglages.theme} remises={reglages.remises} tiktok={reglages.tiktok} onAchatRapide={() => setAchatRapideOuvert(true)} lignes={lignes} reglages={reglages} onQuantite={onQuantite} onRetirer={onRetirer} onVider={onVider} onLandingDetectee={onLandingDetectee} />} />
            <Route path="/favoris" element={<Favoris remises={reglages.remises} />} />
            <Route path="/commander" element={<Commander lignes={lignes} reglages={reglages} onQuantite={onQuantite} onRetirer={onRetirer} onVider={onVider} onAjouter={onAjouter} />} />
            <Route path="/merci/:id" element={<Merci reglages={reglages} />} />
            {/* Adresse racine partagée entre pages statiques ET landing pages
                de produits "non listés" (voir SlugRouter.jsx) — une landing
                page garde ainsi le même lien court "victoury-maroc.com/<nom>"
                qu'une pub pointe dessus, sans le préfixe /product/. */}
            <Route path="/:slug/" element={<SlugRouter onAjouter={onAjouter} theme={reglages.theme} remises={reglages.remises} tiktok={reglages.tiktok} onAchatRapide={() => setAchatRapideOuvert(true)} lignes={lignes} reglages={reglages} onQuantite={onQuantite} onRetirer={onRetirer} onVider={onVider} onLandingDetectee={onLandingDetectee} />} />
            <Route path="/:slug" element={<SlugRouter onAjouter={onAjouter} theme={reglages.theme} remises={reglages.remises} tiktok={reglages.tiktok} onAchatRapide={() => setAchatRapideOuvert(true)} lignes={lignes} reglages={reglages} onQuantite={onQuantite} onRetirer={onRetirer} onVider={onVider} onLandingDetectee={onLandingDetectee} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>

      <Footer telephone={reglages.telephone} theme={reglages.theme} collections={collections} pret={pretFooter} />

      <TiroirPanier
        ouvert={panierOuvert} lignes={lignes} paliers={reglages.paliers} remises={reglages.remises}
        livraison={reglages.livraison} seuilGratuit={reglages.seuilGratuit}
        onFermer={fermerPanier} onQuantite={onQuantite} onRetirer={onRetirer}
      />

      {achatRapideOuvert && (
        <div className="fixed inset-0 z-50 bg-black/50" onClick={() => setAchatRapideOuvert(false)}>
          <div className="absolute inset-x-0 bottom-0 sm:inset-0 sm:m-auto sm:max-w-2xl sm:h-fit sm:max-h-[90vh]
                          bg-white rounded-t-2xl sm:rounded-2xl overflow-y-auto max-h-[92vh]"
            onClick={e => e.stopPropagation()}>
            <button type="button" onClick={() => setAchatRapideOuvert(false)} aria-label="Fermer"
              className="sticky top-3 float-left ms-3 z-10 w-9 h-9 rounded-full bg-white shadow border border-gray-100 grid place-items-center text-ink">
              <X size={18} />
            </button>
            <Suspense fallback={<div className="p-10 text-center text-sm text-gray-400">…</div>}>
              <Commander lignes={lignes} reglages={reglages} onQuantite={onQuantite} onRetirer={onRetirer} onVider={onVider} onAjouter={onAjouter} />
            </Suspense>
          </div>
        </div>
      )}
      <WhatsAppBulle numero={reglages.theme?.footer?.contacts?.whatsapp} icone={reglages.theme?.footer?.contacts?.whatsappIcone} />
      <BulleCustom icone={reglages.theme?.bulleCustom?.icone} lien={reglages.theme?.bulleCustom?.lien} />
      <VoeuxNouvelAn />
      <ExitIntentModal ouvert={exitIntentOuvert} onFermer={() => setExitIntentOuvert(false)}
        numero={reglages.theme?.footer?.contacts?.whatsapp} />
    </div>
    </PrecommandesContexte.Provider>
    </LangProvider>
  );
}

function Administration() {
  useEffect(() => {
    const t = setTimeout(prechargerAdmin, 1200);
    return () => clearTimeout(t);
  }, []);
  return (
    <Suspense fallback={null}>
      <AdminAuth>
        <Routes>
          <Route element={<AdminLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="produits" element={<ProduitsListe />} />
            <Route path="produits/:id" element={<ProduitForm />} />
            <Route path="landing-pages" element={<LandingPagesListe />} />
            <Route path="landing-pages/:id" element={<LandingPageForm />} />
            <Route path="collections" element={<CollectionsListe />} />
            <Route path="media" element={<MediaListe />} />
            <Route path="import-woo" element={<ImportWoo />} />
            <Route path="pages" element={<PagesListe />} />
            <Route path="avis" element={<AvisListe />} />
            <Route path="avis-produits" element={<AvisProduitsListe />} />
            <Route path="codes-promo" element={<CodesPromo />} />
            <Route path="meta-pixel" element={<MetaPixel />} />
            <Route path="theme" element={<EditTheme />} />
            <Route path="remises" element={<RemisesListe />} />
            <Route path="commandes" element={<CommandesListe />} />
            <Route path="paniers-abandonnes" element={<PaniersAbandonnesListe />} />
            <Route path="bloques" element={<Bloques />} />
            <Route path="reservations" element={<Reservations />} />
            <Route path="clients-fideles" element={<ClientsFideles />} />
            <Route path="microsoft-clarity" element={<MicrosoftClarity />} />
            <Route path="tiktok-pixel" element={<TikTokPixel />} />
            <Route path="google-analytics" element={<GoogleAnalytics />} />
            <Route path="reglages" element={<Reglages />} />
          </Route>
        </Routes>
      </AdminAuth>
    </Suspense>
  );
}

export default function App() {
  const { pathname } = useLocation();
  if (pathname === '/store' || pathname.startsWith('/store/')) {
    return (
      <ErrorBoundary>
        <Routes>
          <Route path="/store/*" element={<Administration />} />
        </Routes>
      </ErrorBoundary>
    );
  }
  return (
    <ErrorBoundary>
      <Vitrine />
    </ErrorBoundary>
  );
}
