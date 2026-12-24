import React, { useEffect, useRef, useState } from 'react';
import { enregistrerDebutCommande, enregistrerEtapeFormulaire } from '../lib/visites';
import { Link, useNavigate } from 'react-router-dom';
import { X, Minus, Plus, Banknote, RotateCcw, ShieldCheck, Loader2 } from 'lucide-react';
import { fmtPrix, totalPanier, lignesAvecRemise } from '../lib/pricing';
import { cleLigne } from '../lib/panier';
import { champsManquants, telephoneValide, normaliserTelephone } from '../lib/commande';
import { envoyerCommande } from '../lib/envoi';
import { localiserClient } from '../lib/geoloc';
import { verifierPromo } from '../lib/catalog';
import { lireCodeAuto, oublierCodeAuto } from '../lib/promoAuto';
import { dateDispo } from '../lib/precommande';
import OffreLot from '../components/OffreLot';
import { sourceVisite } from '../lib/source';
import { trackPixel, trackTikTok, sha256, telephonePourMeta, envoyerCAPI, envoyerTikTokCAPI, idEvenement, cookiesFbPourMeta, cookieTtpPourTikTok, correspondanceAvancee, trackGA4 } from '../lib/pixel';
import { useLang } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { miniature, surErreurMiniature } from '../lib/img';
import OffreTimer from '../components/OffreTimer';

// La couleur du thème (--ink, réglable dans /store/theme), pas le vert de la
// sélection de taille — un champ de saisie n'est pas un choix, il ne doit pas
// emprunter la couleur d'un autre geste.
const champ = 'w-full border-2 border-ink px-3 py-3 text-sm focus:outline-none transition-colors';

const normPourMeta = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u0600-\u06ff]/g, '');

export default function Commander({ lignes, reglages, onQuantite, onRetirer, onVider, onAjouter }) {
  const { t: tr, lang } = useLang();
  const navigate = useNavigate();
  const [form, setForm] = useState(() => {
    // Client qui a déjà commandé sur cet appareil : ses coordonnées sont
    // pré-remplies pour lui éviter de les retaper à chaque nouvelle commande.
    try {
      const sauvegarde = JSON.parse(localStorage.getItem('victoury_client_info') || 'null');
      if (sauvegarde) return { nom: '', telephone: '', ville: '', adresse: '', email: '', ...sauvegarde };
    } catch {}
    return { nom: '', telephone: '', ville: '', adresse: '', email: '' };
  });
  const [promo, setPromo] = useState(null);
  const [code, setCode] = useState('');
  const [codeErreur, setCodeErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const [manque, setManque] = useState([]);
  // Le numéro est vérifié dès qu'on quitte la case, pas seulement à l'envoi.
  const [telTouche, setTelTouche] = useState(false);
  // Une seule LIGNE par visite (pas un insert à chaque perte de focus), mais
  // mise à jour à chaque nouvel appel : la ville et l'adresse ne sont
  // connues qu'après le téléphone (premier déclencheur), donc un simple
  // insert-une-fois les ratait toujours. Dernière version envoyée : on ne
  // réinsère que si quelque chose a changé (voir noterPanierAbandonne).
  const derniereSignature = useRef('');
  const panierEnCours = useRef(false);
  // Un seul envoi par visite, même chose : Meta a déjà ce qui était rempli
  // dès le premier envoi, pas besoin de le renvoyer à chaque champ suivant.
  const emailEnvoyeCapi = useRef(false);
  // Sur iPhone, quitter Safari (bouton Accueil, balayer l'appli, fermer
  // l'onglet) ne déclenche PAS toujours l'événement "blur" du champ
  // téléphone — surtout si le client tape le numéro puis quitte direct sans
  // toucher un autre champ. Le seul "blur" ratait alors systématiquement ce
  // cas. Ce ref donne aux évènements de fermeture de page un accès à l'état
  // le plus récent, sans dépendre de la fermeture (closure) au moment où
  // l'écouteur a été posé.
  const etatActuel = useRef({ form, lignes });
  useEffect(() => { etatActuel.current = { form, lignes }; });

  // Demandée dès l'arrivée sur la page, pas au clic sur "Valider" : elle a
  // ainsi le temps d'aboutir (permission + reverse-geocoding) avant que le
  // client ne finisse de remplir le formulaire. Un refus ou un échec ne
  // bloque jamais rien — geoGPS.current reste simplement null, et le
  // serveur retombe sur la géolocalisation par IP (voir api/commande.js).
  const geoGPS = useRef(null);
  useEffect(() => {
    // Réglable dans /store/reglages ("Localisation GPS") : coupé, la
    // demande d'autorisation du navigateur ne part jamais.
    if (reglages?.geoGPSActif === false) return;
    localiserClient().then(g => { geoGPS.current = g; });
  }, [reglages?.geoGPSActif]);

  const t = totalPanier(lignes, {
    paliers: reglages?.paliers, remises: reglages?.remises, promo, livraison: reglages?.livraison, seuilGratuit: reglages?.seuilGratuit,
  });
  const u = (k, v) => {
    setForm(f => ({ ...f, [k]: v }));
    setManque(m => m.filter(x => x !== k));
    if (String(v || '').trim()) enregistrerEtapeFormulaire(`champ:${k}`);
  };

  // Une seule fois à l'arrivée sur la page : la publicité doit voir un panier
  // qui entre en commande, pas chaque changement de quantité qui le précède.
  useEffect(() => {
    enregistrerDebutCommande();
    const eventID = idEvenement('checkout');
    trackPixel('InitiateCheckout', {
      value: t.total, currency: 'MAD', num_items: t.articles,
      content_ids: lignes.map(l => l.slug), content_type: 'product',
    }, eventID);
    trackTikTok('InitiateCheckout', {
      contents: lignes.map(l => ({ content_id: l.slug, content_type: 'product', content_name: l.name, price: l.price, quantity: l.qty })),
      value: t.total, currency: 'MAD',
    }, eventID);
    trackGA4('begin_checkout', {
      currency: 'MAD', value: t.total,
      items: lignes.map(l => ({ item_id: l.slug, item_name: l.name, price: l.price, quantity: l.qty })),
    });
    if (reglages?.tiktok?.enabled && reglages?.tiktok?.pixelId) {
      envoyerTikTokCAPI(reglages.tiktok.pixelId, [{
        event: 'InitiateCheckout', event_time: Math.floor(Date.now() / 1000), event_id: eventID,
        user: cookieTtpPourTikTok(),
        page: { url: window.location.href },
        properties: {
          contents: lignes.map(l => ({ content_id: l.slug, content_type: 'product', content_name: l.name, price: l.price, quantity: l.qty })),
          value: t.total, currency: 'MAD',
        },
      }], reglages.tiktok.testCode).catch(() => {});
    }
    // Doublon côté serveur du même évènement, avec le même event_id (Meta
    // déduplique) : un client (ou son ad-blocker) qui empêche le pixel
    // navigateur de charger laissait jusqu'ici cette étape — la plus proche
    // de l'achat après le panier — invisible à la publicité. Pas encore de
    // nom/téléphone à ce stade (le client vient d'arriver sur la page) :
    // seuls les cookies _fbp/_fbc et l'IP/user-agent (ajoutés côté serveur)
    // identifient cet évènement, mais ça suffit à ne pas le perdre.
    if (reglages?.pixel?.enabled && reglages?.pixel?.pixelId) {
      envoyerCAPI(reglages.pixel.pixelId, [{
        event_name: 'InitiateCheckout', event_time: Math.floor(Date.now() / 1000),
        event_id: eventID, action_source: 'website', event_source_url: window.location.href,
        user_data: cookiesFbPourMeta(),
        custom_data: { value: t.total, currency: 'MAD', num_items: t.articles },
      }], reglages.pixel.testCode).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dès que le téléphone est plausible : le client a une vraie intention
  // d'achat, qu'il valide ou non ensuite. Silencieux et non bloquant — un
  // souci d'écriture ici ne doit jamais gêner la commande elle-même.
  function noterPanierAbandonne(etat) {
    if (panierEnCours.current) return;
    const { form: f, lignes: l } = etat || etatActuel.current;
    const chiffres = f.telephone.replace(/\D/g, '');
    if (chiffres.length < 9 || !l.length) return;
    panierEnCours.current = true;
    const donnees = {
      nom: f.nom || null,
      telephone: f.telephone,
      ville: f.ville || null,
      adresse: f.adresse || null,
      // La source de la visite (Facebook, Instagram, TikTok…) voyage avec les
      // lignes : la table n'a pas de colonne pour elle, et lignes est libre.
      lignes: l.map(x => ({ name: x.name, size: x.size, color: x.color, qty: x.qty, price: x.price, source: sourceVisite(window.location.search, document.referrer, navigator.userAgent) })),
      total: totalPanier(l, {
        paliers: reglages?.paliers, remises: reglages?.remises, promo, livraison: reglages?.livraison, seuilGratuit: reglages?.seuilGratuit,
      }).total,
    };
    /* Toujours une INSERTION, sans relecture : un visiteur n'a le droit ni
       de relire ni de modifier une ligne (lecture réservée à l'administration),
       et « insert().select() » échouait donc en silence pour tous les vrais
       clients — seuls les tests faits connecté à /store s'enregistraient.
       Chaque nouvelle info (adresse…) ajoute une ligne ; la page de relance
       ne garde que la plus récente par téléphone. */
    const signature = JSON.stringify(donnees);
    if (signature === derniereSignature.current) { panierEnCours.current = false; return; }
    supabase.from('shop_paniers_abandonnes').insert(donnees).then(({ error }) => {
      panierEnCours.current = false;
      if (!error) derniereSignature.current = signature;
    }, () => { panierEnCours.current = false; });
  }

  /* Commande refusée par le serveur : une ligne de plus dans les paniers
     abandonnés, avec la raison. Sans la colonne `refus` (SQL pas encore
     passé), la ligne s'enregistre quand même, sans la raison. */
  function noterRefus(raison) {
    const f = etatActuel.current.form, l = etatActuel.current.lignes;
    if (!l.length || f.telephone.replace(/\D/g, '').length < 9) return;
    const donnees = {
      nom: f.nom || null, telephone: f.telephone, ville: f.ville || null, adresse: f.adresse || null,
      lignes: l.map(x => ({ name: x.name, size: x.size, color: x.color, qty: x.qty, price: x.price })),
      total: t.total,
      refus: String(raison).slice(0, 300),
    };
    supabase.from('shop_paniers_abandonnes').insert(donnees).then(({ error }) => {
      if (error && /refus/i.test(error.message || '')) {
        const { refus, ...sans } = donnees; // eslint-disable-line no-unused-vars
        supabase.from('shop_paniers_abandonnes').insert(sans).then(() => {}, () => {});
      }
    }, () => {});
  }

  // Meta recommande d'envoyer e-mail/ville/prénom/nom dès qu'ils sont connus
  // pour l'évènement "Paiement initié" (Gestionnaire d'évènements →
  // Optimisez les performances — +22,31 % de conversions supplémentaires
  // signalées en moyenne avec l'e-mail à elle seule). Envoyé en clair à
  // l'arrivée sur la page (avant que le client n'ait rien tapé), cet
  // évènement ne portait jusqu'ici que les cookies _fbp/_fbc, aucune
  // identité. Un évènement complémentaire, avec un nouvel identifiant (pas de
  // doublon avec celui de l'arrivée), donne à Meta un signal de
  // correspondance bien plus fort dès qu'un de ces champs est renseigné —
  // sans attendre l'achat. Envoyé une seule fois, avec tout ce qui est déjà
  // rempli à cet instant (pas forcément tout) — inutile d'attendre que
  // chaque champ soit rempli pour profiter de ceux qui le sont déjà.
  function noterInfosInitiateCheckout() {
    if (emailEnvoyeCapi.current) return;
    const email = String(form.email || '').trim().toLowerCase();
    const ville = String(form.ville || '').trim();
    const [prenom, ...reste] = String(form.nom || '').trim().split(/\s+/).filter(Boolean);
    const aQuelqueChose = email.includes('@') || ville || prenom;
    if (!aQuelqueChose || !reglages?.pixel?.enabled || !reglages?.pixel?.pixelId) return;
    emailEnvoyeCapi.current = true;
    Promise.all([
      email.includes('@') ? sha256(email) : null,
      ville ? sha256(ville.toLowerCase()) : null,
      prenom ? sha256(prenom.toLowerCase()) : null,
      reste.length ? sha256(reste.join(' ').toLowerCase()) : null,
    ]).then(([em, ct, fn, ln]) => envoyerCAPI(reglages.pixel.pixelId, [{
      event_name: 'InitiateCheckout', event_time: Math.floor(Date.now() / 1000),
      event_id: idEvenement('checkout-infos'), action_source: 'website', event_source_url: window.location.href,
      user_data: {
        ...(em ? { em: [em] } : {}), ...(ct ? { ct: [ct] } : {}),
        ...(fn ? { fn: [fn] } : {}), ...(ln ? { ln: [ln] } : {}),
        ...cookiesFbPourMeta(),
      },
      custom_data: { value: t.total, currency: 'MAD', num_items: t.articles },
    }], reglages.pixel.testCode)).catch(() => { emailEnvoyeCapi.current = false; });
  }

  // Filet de sécurité pour iOS : "pagehide" et l'onglet qui devient caché
  // sont les seuls signaux fiables sur Safari mobile quand l'appli est
  // quittée sans qu'aucun champ ne perde le focus au sens classique.
  useEffect(() => {
    const surFermeture = () => noterPanierAbandonne();
    const surVisibilite = () => { if (document.visibilityState === 'hidden') surFermeture(); };
    document.addEventListener('visibilitychange', surVisibilite);
    window.addEventListener('pagehide', surFermeture);
    return () => {
      document.removeEventListener('visibilitychange', surVisibilite);
      window.removeEventListener('pagehide', surFermeture);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Code arrivé par le lien d'une pub : appliqué sans rien demander, même
  // quand le champ « code promo » est masqué pour les autres visiteurs.
  const [codeAuto, setCodeAuto] = useState(false);
  useEffect(() => {
    const auto = lireCodeAuto();
    if (!auto || promo) return;
    verifierPromo(auto, t.sousTotal - t.remiseQuantite).then(p => {
      if (!p) { oublierCodeAuto(); return; }
      setCode(auto); setPromo(p); setCodeAuto(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function appliquerCode() {
    setCodeErreur('');
    if (!code.trim()) return;
    const p = await verifierPromo(code, t.sousTotal - t.remiseQuantite);
    if (!p) { setPromo(null); setCodeErreur('Code invalide ou expiré'); return; }
    setPromo(p);
  }

  // Un code appliqué avec un panier à 300 DH reste valable côté état même si
  // le client retire ensuite un article et retombe sous le minimum requis —
  // rien ne le revérifiait, et la remise restait affichée/appliquée à tort.
  const apresQuantite = t.sousTotal - t.remiseQuantite;
  useEffect(() => {
    if (!promo) return;
    verifierPromo(code, apresQuantite).then(p => {
      if (!p) { setPromo(null); setCodeErreur('Code désormais invalide pour ce panier'); }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apresQuantite]);

  async function valider() {
    setErreur('');
    enregistrerEtapeFormulaire('envoi');
    const m = champsManquants(form, lignes);
    if (m.length) { setManque(m); enregistrerEtapeFormulaire(`manque:${m.join(',')}`); return; }
    setEnvoi(true);
    const r = await envoyerCommande(form, lignes, t.total, promo ? code : undefined, geoGPS.current);
    setEnvoi(false);
    if (!r.ok) {
      setErreur(r.error || 'Envoi impossible. Réessayez.');
      // La cliente A cliqué « تأكيد الطلب » et le site a refusé : le panier
      // garde la raison, visible dans « Paniers abandonnés » de /store.
      if (!r.manque?.length) noterRefus(r.error || 'Envoi impossible (raison inconnue)');
      enregistrerEtapeFormulaire(`erreur:${r.manque?.length ? `manque ${r.manque.join(',')}` : (r.error || 'inconnue')}`);
      return;
    }
    /* Identifiant STABLE (pas idEvenement, qui est aléatoire) : `useMetaCapi`
       (admin, voir src/hooks/useMetaCapi.js) renvoie un second évènement
       "Purchase" à Meta plus tard, quand la commande passe "Livré" — avec le
       même identifiant `${id}:Purchase`. Sans cette correspondance EXACTE,
       Meta comptait CHAQUE commande passée ici (paiement à la livraison, pas
       encore garanti) puis, à la livraison confirmée, l'admin renvoyait un
       second "Achat" avec un identifiant différent — doublant le nombre
       d'achats réellement compté (et donc son coût par achat) alors qu'une
       seule vente a eu lieu. Avec le même identifiant des deux côtés (et
       navigateur+serveur ici), Meta déduplique les trois en un seul achat. */
    const eventID = `${r.id}:Purchase`;
    // Réinjecte e-mail/téléphone dans le pixel navigateur (haché par le pixel
    // lui-même, jamais transmis en clair) juste avant l'évènement Purchase :
    // sans ça, le pixel n'associait cet achat à AUCUNE identité, seulement le
    // relais serveur ci-dessous le faisait — l'évènement navigateur (souvent
    // reçu plus vite que le relais) restait donc mal apparié chez Meta.
    await correspondanceAvancee(reglages?.pixel?.pixelId, { email: form.email, telephone: form.telephone });
    // order_id : le numéro de commande, comme côté serveur (Meta le compte
    // dans « Couverture de l'ID de commande »).
    trackPixel('Purchase', { value: t.total, currency: 'MAD', content_ids: lignes.map(l => l.slug), content_type: 'product', order_id: r.id }, eventID);
    trackTikTok('CompletePayment', {
      contents: lignes.map(l => ({ content_id: l.slug, content_type: 'product', content_name: l.name, price: l.price, quantity: l.qty })),
      value: t.total, currency: 'MAD',
    }, eventID);
    trackGA4('purchase', {
      transaction_id: r.id, currency: 'MAD', value: t.total,
      items: lignes.map(l => ({ item_id: l.slug, item_name: l.name, price: l.price, quantity: l.qty })),
    });
    if (reglages?.pixel?.enabled && reglages?.pixel?.pixelId) {
      // Sans e-mail collecté (le formulaire n'en demande pas), le téléphone reste
      // le signal d'identification principal — mais le nom, la ville et les
      // cookies _fbp/_fbc du pixel navigateur donnent à Meta plusieurs signaux
      // supplémentaires pour rattacher l'achat à la bonne personne/session
      // publicitaire ("qualité de correspondance des évènements" dans le
      // Gestionnaire d'évènements). client_ip_address/client_user_agent sont
      // ajoutés côté serveur (api/meta-capi.js), qui seul connaît la vraie
      // adresse IP de l'appelant.
      const [prenom, ...reste] = String(form.nom || '').trim().split(/\s+/);
      const email = String(form.email || '').trim().toLowerCase();
      Promise.all([
        sha256(telephonePourMeta(form.telephone)),
        // Normalisation Meta : minuscules, sans espace ni ponctuation — la même
        // que l'application (src/lib/metaCapi.js), sinon les empreintes diffèrent.
        prenom ? sha256(normPourMeta(prenom)) : null,
        reste.length ? sha256(normPourMeta(reste.join(''))) : null,
        form.ville ? sha256(normPourMeta(form.ville)) : null,
        // Identifiant CLIENT (dérivé du téléphone), identique à celui de
        // l'application : Meta relie l'achat et sa livraison à la même personne.
        sha256(`victoury:${telephonePourMeta(form.telephone)}`),
        email.includes('@') ? sha256(email) : null,
      ]).then(([ph, fn, ln, ct, externalId, em]) => envoyerCAPI(reglages.pixel.pixelId, [{
        event_name: 'Purchase', event_time: Math.floor(Date.now() / 1000),
        event_id: eventID, action_source: 'website', event_source_url: window.location.href,
        user_data: {
          ph: [ph], external_id: [externalId],
          ...(fn ? { fn: [fn] } : {}), ...(ln ? { ln: [ln] } : {}), ...(ct ? { ct: [ct] } : {}),
          ...(em ? { em: [em] } : {}),
          ...cookiesFbPourMeta(),
        },
        custom_data: { value: t.total, currency: 'MAD', order_id: r.id },
      }], reglages.pixel.testCode)).catch(() => {});
    }
    if (reglages?.tiktok?.enabled && reglages?.tiktok?.pixelId) {
      const emailTt = String(form.email || '').trim().toLowerCase();
      Promise.all([
        sha256(telephonePourMeta(form.telephone)),
        emailTt.includes('@') ? sha256(emailTt) : null,
      ]).then(([phone, email]) => envoyerTikTokCAPI(reglages.tiktok.pixelId, [{
        event: 'CompletePayment', event_time: Math.floor(Date.now() / 1000), event_id: eventID,
        // external_id = le visiteur (ajouté par envoyerTikTokCAPI), le même
        // que sur ViewContent/AddToCart : TikTok relie l'achat au parcours.
        user: { phone, ...(email ? { email } : {}), ...cookieTtpPourTikTok() },
        page: { url: window.location.href },
        properties: {
          contents: lignes.map(l => ({ content_id: l.slug, content_type: 'product', content_name: l.name, price: l.price, quantity: l.qty })),
          value: t.total, currency: 'MAD',
        },
      }], reglages.tiktok.testCode)).catch(() => {});
    }
    try {
      localStorage.setItem('victoury_client_info', JSON.stringify({ nom: form.nom, telephone: form.telephone, ville: form.ville, adresse: form.adresse }));
    } catch {}
    onVider();
    // Le panier est vidé juste avant (onVider) : sans les transmettre ici,
    // la page de remerciement n'aurait plus aucun moyen de savoir ce qui a
    // été commandé pour l'afficher — re-questionner Supabase par id public
    // exposerait la commande de n'importe quel client à qui devine/partage
    // son numéro.
    navigate(`/merci/${r.id}`, { state: { form, lignes, total: t.total } });
  }

  if (!lignes.length) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-24 text-center">
        <p className="text-sm text-gray-400">{tr('panierVide')}</p>
        <Link to="/" className="inline-block mt-6 border border-ink px-8 py-3 text-[11px] tracking-widest uppercase">
          {tr('retourBoutique')}
        </Link>
      </div>
    );
  }

  // Même donnée que le tiroir panier : la remise de chaque article, pas
  // seulement le total en bas — utile ici puisque la caisse a sa propre
  // vue du panier, indépendante du tiroir.
  const remisesEffectives = reglages?.remises?.length ? reglages.remises : (reglages?.paliers?.length ? [{ active: true, paliers: reglages.paliers }] : []);
  const lignesRemisees = lignesAvecRemise(lignes, remisesEffectives);

  const enErreur = (k) => manque.includes(k) ? 'border-red-400' : '';
  // La mise en page reste toujours LTR (voir i18n.jsx), mais un champ de
  // saisie n'est pas une grille d'icônes : un label et un texte arabes qui
  // démarrent collés à gauche se lisent à l'envers pour qui lit de droite à
  // gauche. L'alignement du texte suit la langue, indépendamment du sens de
  // la mise en page.
  const ar = lang === 'ar';
  const alignTexte = ar ? 'text-right' : 'text-left';
  const dirTexte = ar ? 'rtl' : 'ltr';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <h1 className="text-center text-sm text-ink font-medium">
        {tr('coordonnees')}
      </h1>

      <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-10">
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={`block text-sm text-ink font-medium mb-1.5 ${alignTexte}`}>{tr('nomComplet')} <span className="text-red-500">*</span></label>
              <input value={form.nom} onChange={e => u('nom', e.target.value)} onBlur={noterInfosInitiateCheckout}
                dir={dirTexte} className={`${champ} ${alignTexte} ${enErreur('nom')}`} />
            </div>
            <div>
              <label className={`block text-sm text-ink font-medium mb-1.5 ${alignTexte}`}>{tr('telephone')} <span className="text-red-500">*</span></label>
              <input value={form.telephone} onChange={e => u('telephone', e.target.value)}
                onBlur={() => { setTelTouche(true); noterPanierAbandonne(); noterInfosInitiateCheckout(); correspondanceAvancee(reglages?.pixel?.pixelId, { email: form.email, telephone: form.telephone }); }}
                inputMode="tel" autoComplete="tel" placeholder="06 12 34 56 78" dir="ltr"
                className={`${champ} text-left ${enErreur('telephone')} ${telTouche && form.telephone && !telephoneValide(form.telephone) ? 'border-red-400' : ''}`} />
              {(manque.includes('telephone') || (telTouche && form.telephone && !telephoneValide(form.telephone))) ? (
                <p className={`mt-1 text-[11px] text-red-500 ${alignTexte}`}>
                  {(() => {
                    const n = normaliserTelephone(form.telephone).length;
                    if (lang === 'ar') return n && n !== 10 ? `الرقم فيه ${n} أرقام — خاصو يكون 10 أرقام (مثال: 06 12 34 56 78)` : 'رقم هاتف مغربي مكوّن من 10 أرقام، كيبدا بـ 05 أو 06 أو 07';
                    return n && n !== 10 ? `Le numéro a ${n} chiffres — il en faut 10 (ex. 06 12 34 56 78)` : 'Numéro marocain à 10 chiffres, commençant par 05, 06 ou 07';
                  })()}
                </p>
              ) : telephoneValide(form.telephone) ? (
                <p className={`mt-1 text-[11px] text-emerald-600 ${alignTexte}`}>✓ {normaliserTelephone(form.telephone)}</p>
              ) : null}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={`block text-sm text-ink font-medium mb-1.5 ${alignTexte}`}>{tr('ville')} <span className="text-red-500">*</span></label>
              <input value={form.ville} onChange={e => u('ville', e.target.value)}
                onBlur={() => { noterInfosInitiateCheckout(); noterPanierAbandonne(); }}
                dir={dirTexte} className={`${champ} ${alignTexte} ${enErreur('ville')}`} />
            </div>
            <div>
              <label className={`block text-sm text-ink font-medium mb-1.5 ${alignTexte}`}>{tr('adresse')} <span className="text-red-500">*</span></label>
              <input value={form.adresse} onChange={e => u('adresse', e.target.value)} onBlur={() => noterPanierAbandonne()}
                dir={dirTexte} className={`${champ} ${alignTexte} ${enErreur('adresse')}`} />
            </div>
          </div>
        </div>

        <div className="bg-sand p-5 min-w-0">
          <div className="space-y-4">
            {lignesRemisees.map(l => (
              <div key={cleLigne(l)} className="flex gap-3">
                <div className="w-16 h-20 bg-white shrink-0">
                  {l.image && <img src={miniature(l.image)} onError={(e) => surErreurMiniature(e, l.image)} alt="" loading="lazy" className="w-full h-full object-cover" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm">{l.name}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {[l.color, l.size].filter(Boolean).join(' · ')}
                  </p>
                  {l.precommande && (
                    <p className="text-[11px] text-amber-700 font-medium mt-0.5">
                      {ar ? `⏳ حجز — متوفرة ابتداءً من ${dateDispo(l.precommande, true)}` : `⏳ Réservation — disponible le ${dateDispo(l.precommande)}`}
                    </p>
                  )}
                  {/* Même signal que le tiroir panier : rouge, quand une remise
                      par quantité s'applique à cette ligne précise. */}
                  {l.remiseDh > 0 && (
                    <span className="inline-block mt-1.5 bg-red-600 text-white text-[10px] font-medium px-2 py-1 rounded">
                      RÉDUCTION {l.remisePourcent}% (−{fmtPrix(l.remiseDh, lang)})
                    </span>
                  )}
                  {onQuantite && (
                    <div className="flex items-center gap-2 mt-2">
                      <button onClick={() => onQuantite(cleLigne(l), l.qty - 1)}
                        className="w-7 h-7 border border-gray-200 bg-white grid place-items-center" aria-label={tr('quantiteMinus')}>
                        <Minus size={12} />
                      </button>
                      <span className="text-sm w-6 text-center">{l.qty}</span>
                      <button onClick={() => onQuantite(cleLigne(l), l.qty + 1)}
                        className="w-7 h-7 border border-gray-200 bg-white grid place-items-center" aria-label={tr('quantitePlus')}>
                        <Plus size={12} />
                      </button>
                    </div>
                  )}
                </div>
                <div className="text-right">
                  {l.remiseDh > 0 ? (
                    <>
                      <p className="text-sm font-medium text-red-600">{fmtPrix(l.price * l.qty - l.remiseDh, lang)}</p>
                      <p className="text-xs text-gray-400 line-through">{fmtPrix(l.price * l.qty, lang)}</p>
                    </>
                  ) : (
                    <p className="text-sm">{fmtPrix(l.price * l.qty, lang)}</p>
                  )}
                  <button onClick={() => onRetirer(cleLigne(l))} className="mt-1 text-gray-300 hover:text-red-500" aria-label={tr('retirer')}>
                    <X size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Offre par quantité à une pièce près : se complète ici même. */}
          <OffreLot lignes={lignes} remises={remisesEffectives} onQuantite={onQuantite} onAjouter={onAjouter} />

          {/* dir={dirTexte} ici : la ligne "libellé — montant" doit se lire
              dans le même sens que la langue (libellé côté départ de
              lecture, montant côté fin) — en arabe, le libellé à droite et
              le montant à gauche, l'inverse de ce qu'un simple
              "justify-between" (toujours LTR) donnait. */}
          <div dir={dirTexte} className="mt-6 pt-4 border-t border-gray-200 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-gray-500">{tr('sousTotal')}</span><span>{fmtPrix(t.sousTotal, lang)}</span></div>
            {t.remiseQuantite > 0 && (
              <div className="flex justify-between text-green-700"><span>{tr('remise')}</span><span>−{fmtPrix(t.remiseQuantite, lang)}</span></div>
            )}
            {t.remisePromo > 0 && (
              <div className="flex justify-between text-green-700"><span>{tr('codePromo')}</span><span>−{fmtPrix(t.remisePromo, lang)}</span></div>
            )}
            <div className="flex justify-between">
              <span className="text-gray-500">{lang === 'ar' ? 'التوصيل' : 'Livraison'}</span>
              <span>{t.livraison > 0 ? fmtPrix(t.livraison, lang) : (lang === 'ar' ? 'مجاني' : 'Gratuite')}</span>
            </div>
            {/* Le total en vert (pas juste en noir comme le reste) : la
                dernière chose que le client lit avant de valider, et un
                montant qui tranche visuellement se lit comme "un bon prix"
                plutôt que comme une grosse somme intimidante. */}
            <div className="flex justify-between pt-2 border-t border-gray-200 font-medium">
              <span>{lang === 'ar' ? 'المجموع الكلي' : 'Total'}</span>
              <span className="text-green-600 font-bold text-base">{fmtPrix(t.total, lang)}</span>
            </div>
          </div>

          {codeAuto && promo && t.remisePromo > 0 && (
            <p className="mt-4 text-xs text-green-800 bg-green-50 border border-green-200 p-3 text-center font-medium">
              {lang === 'ar'
                ? <>🎉 تخفيض خاص ليك مطبق: <bdi dir="ltr">−{fmtPrix(t.remisePromo, lang)}</bdi></>
                : <>🎉 Votre réduction est appliquée : −{fmtPrix(t.remisePromo, lang)}</>}
            </p>
          )}

          {reglages?.codePromoActif !== false && !codeAuto && (
            <>
              <div className="mt-4 flex gap-2">
                <input value={code} onChange={e => setCode(e.target.value)} placeholder={tr('codePromo')}
                  className="flex-1 border border-gray-200 px-3 py-2.5 text-sm bg-white" />
                <button onClick={appliquerCode} className="px-4 bg-ink text-white text-[11px] tracking-widest uppercase">
                  {tr('appliquer')}
                </button>
              </div>
              {codeErreur && <p className="mt-1 text-[11px] text-red-500">{codeErreur}</p>}
            </>
          )}

          {erreur && <p className="mt-4 text-xs text-red-600 bg-red-50 p-3">{erreur}</p>}

          {/* Message d'absence : volontairement PAS ici — avant l'envoi, il
              pourrait décourager la cliente. Il s'affiche une fois la
              commande validée, en fenêtre sur la page Merci. */}

          {/* Vert vif plutôt que le noir de marque (bg-ink) : c'est le
              dernier geste avant l'achat, il doit sauter aux yeux au milieu
              d'un formulaire par ailleurs sobre — pas se fondre avec le
              reste des boutons noirs de la page. */}
          {/* Pas d'animation ici (contrairement au bouton "Acheter
              maintenant" de la fiche produit) : celle-ci tournait encore
              pendant que la commande partait, donnant une impression de
              lenteur au moment précis où le client clique pour de bon. */}
          <button onClick={valider} disabled={envoi}
            className="mt-5 w-full bg-orange-600 hover:bg-orange-700 text-white py-4 text-sm font-semibold tracking-widest uppercase disabled:opacity-60 transition-colors shadow-lg shadow-orange-600/30">
            {envoi
              ? <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> {tr('envoiEnCours')}</span>
              : tr('validerCommande')}
          </button>
          <OffreTimer className="mt-2 justify-center" />

          {/* Rappel des garanties juste sous le bouton : c'est LA seconde
              d'hésitation avant de valider — le doute ("et si le produit ne
              me convient pas ?", "et si ça n'arrive jamais ?") se lève ici,
              pas plus haut dans la page où personne n'y pense encore. */}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="flex flex-col items-center gap-1">
              <Banknote size={16} className="text-ink" />
              <span className="text-[10px] text-gray-500 leading-tight">{tr('paiementLivraison')}</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <RotateCcw size={16} className="text-ink" />
              <span className="text-[10px] text-gray-500 leading-tight">
                {lang === 'ar' ? 'إمكانية التبديل خلال 3 أيام' : 'Échange possible sous 3 jours'}
              </span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <ShieldCheck size={16} className="text-ink" />
              <span className="text-[10px] text-gray-500 leading-tight">
                {lang === 'ar' ? 'التحقق قبل الدفع' : 'Vérifiez avant de payer'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
