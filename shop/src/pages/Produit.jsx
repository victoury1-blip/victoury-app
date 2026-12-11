import React, { useEffect, useRef, useState } from 'react';
import { enregistrerVueProduit } from '../lib/visites';
import { useParams } from 'react-router-dom';
import { ChevronDown, ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import { fmtPrix, fmtMontant, prixLot, remiseQuantiteGroupee } from '../lib/pricing';
import { chargerProduit, chargerCouleurs, chargerProduitsLies, chargerRuptures } from '../lib/catalog';
import { paliersEffectifs } from '../lib/remises';
import { trackPixel, trackTikTok, trackGA4, envoyerTikTokCAPI, cookieTtpPourTikTok, idEvenement } from '../lib/pixel';
import AvisProduit, { ResumeAvis } from '../components/AvisProduit';
import GarantiesGrid from '../components/GarantiesGrid';
import CarrouselProduits from '../components/CarrouselProduits';
import { useLang } from '../lib/i18n';
import { miniature, surErreurMiniature, miniatureHero } from '../lib/img';
import { IconeWhatsApp } from '../components/icons';
import { numeroWhatsApp } from '../lib/commande';
import LandingVente from '../components/LandingVente';
import GuideTailles from '../components/GuideTailles';
import { produitAvecGrille } from '../lib/guideTailles';
import { lignePromoWhatsApp } from '../lib/promoAuto';
import { reservationProduit, reservationTaille, dateDispo } from '../lib/precommande';
import { useSeo, jsonLdProduit } from '../lib/seo';
import { estReelle, altPropre } from '../lib/photoReelle';
import FicheEntretien from '../components/FicheEntretien';

function Accordeon({ titre, children }) {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [ouvert, setOuvert] = useState(false);
  if (!children) return null;
  return (
    <div className="border-t border-gray-100" dir={ar ? 'rtl' : 'ltr'}>
      <button onClick={() => setOuvert(v => !v)}
        className="w-full flex items-center justify-between py-4 text-xs tracking-widest uppercase">
        {titre}
        <ChevronDown size={16} className={`text-gray-400 transition-transform ${ouvert ? 'rotate-180' : ''}`} />
      </button>
      {ouvert && <div className={`pb-5 text-sm text-gray-600 leading-relaxed whitespace-pre-line ${ar ? 'text-right' : 'text-left'}`}>{children}</div>}
    </div>
  );
}

export default function Produit({ onAjouter, theme, remises, tiktok, onAchatRapide, lignes, reglages, onQuantite, onRetirer, onVider, onLandingDetectee }) {
  const { t, offreLot, lang } = useLang();
  const ar = lang === 'ar';
  const { slug } = useParams();
  const [produit, setProduit] = useState(null);
  const [couleurs, setCouleurs] = useState([]);
  const [taille, setTaille] = useState('');
  const [chargement, setChargement] = useState(true);
  const [produitsLies, setProduitsLies] = useState([]);
  const [similaires, setSimilaires] = useState([]);
  const [ruptures, setRuptures] = useState({});
  // Suggestion "achetés ensemble" : coché par défaut, le client n'a qu'à
  // décocher s'il ne veut que l'article courant — plus rapide que de devoir
  // ouvrir une seconde fiche et refaire tout le parcours d'ajout au panier.
  const [inclurePartenaire, setInclurePartenaire] = useState(true);
  const [tailleBundle, setTailleBundle] = useState('');
  const [photoActive, setPhotoActive] = useState(0);
  // Zoom plein écran sur la photo — un tap pour entrer, un sur la croix
  // (ou en dehors de la photo) pour sortir. `zoomNiveau` à 2 fait grossir
  // la photo d'un second tap, pas une vraie pince à deux doigts (pas
  // nécessaire ici, la photo est déjà grande plein écran).
  const [zoomOuvert, setZoomOuvert] = useState(false);
  const [zoomNiveau, setZoomNiveau] = useState(1);
  const [guideOuvert, setGuideOuvert] = useState(false);
  const carouselRef = useRef(null);

  // Rien n'indiquait qu'il y avait d'autres photos à côté du swipe au doigt —
  // les flèches le rendent visible, et servent aussi de clic direct pour qui
  // ne pense pas à glisser. Vignette cliquée = même mécanisme.
  // Première taille en stock ; à défaut, si le produit est en réservation,
  // la première taille tout court (elle se réserve).
  const tailleParDefaut = (p) => p?.sizes?.find(s => s.stock > 0)?.size
    || (reservationProduit(reglages?.precommandes, p?.id) ? p?.sizes?.[0]?.size : '') || '';

  function irVersPhoto(i, total) {
    const cible = Math.max(0, Math.min(total - 1, i));
    setPhotoActive(cible);
    const largeur = carouselRef.current?.clientWidth;
    if (largeur) carouselRef.current.scrollTo({ left: cible * largeur, behavior: 'smooth' });
  }

  useEffect(() => {
    setChargement(true); setTaille('');
    chargerProduit(slug)
      .then(async p => {
        setProduit(p);
        // La première taille disponible est déjà choisie : le client qui ne
        // regarde même pas cette ligne peut quand même ajouter au panier, et
        // celui qui veut une autre taille n'a qu'à cliquer dessus.
        setTaille(tailleParDefaut(p));
        setPhotoActive(0);
        // Pastilles de couleur : seulement pour les produits reliés en groupe
        // (le repli « même modèle dans la collection » a été retiré à la demande).
        const cs = p?.group_id ? await chargerCouleurs(p.group_id) : [];
        setCouleurs(cs);
        const lies = p ? await chargerProduitsLies(p.collection_id, p.id) : [];
        setProduitsLies(lies);
        // Carrousel sous le bouton WhatsApp : un peu plus large que la grille.
        if (p) chargerRuptures([p.id]).then(setRuptures);
        if (p) chargerProduitsLies(p.collection_id, p.id, 10).then(setSimilaires).catch(() => setSimilaires(lies));
        setInclurePartenaire(true);
        setTailleBundle(lies[0]?.sizes?.find(s => s.stock > 0)?.size || '');
        if (p) {
          enregistrerVueProduit(p.name);
          trackPixel('ViewContent', {
            content_name: p.name, content_ids: [p.slug], content_type: 'product',
            value: p.price, currency: 'MAD',
          });
          trackTikTok('ViewContent', {
            contents: [{ content_id: p.slug, content_type: 'product', content_name: p.name, price: p.price, quantity: 1 }],
            value: p.price, currency: 'MAD',
          });
          // Doublon serveur — même raison qu'AddToCart (voir App.jsx) : le
          // Gestionnaire de publicités TikTok signalait "View content :
          // aucune activité récente" faute d'un relais fiable ici.
          if (tiktok?.enabled && tiktok?.pixelId) {
            envoyerTikTokCAPI(tiktok.pixelId, [{
              event: 'ViewContent', event_time: Math.floor(Date.now() / 1000), event_id: idEvenement('viewcontent'),
              user: cookieTtpPourTikTok(),
              page: { url: window.location.href },
              properties: {
                contents: [{ content_id: p.slug, content_type: 'product', content_name: p.name, price: p.price, quantity: 1 }],
                value: p.price, currency: 'MAD',
              },
            }], tiktok.testCode).catch(() => {});
          }
          trackGA4('view_item', {
            currency: 'MAD', value: p.price,
            items: [{ item_id: p.slug, item_name: p.name, price: p.price }],
          });
        }
      })
      .catch(() => setProduit(null))
      .finally(() => setChargement(false));
    window.scrollTo(0, 0);
  }, [slug]);

  // Prévient le parent (App.jsx) dès que l'on sait si cette fiche est une
  // landing page — il masque alors bandeau d'annonce, en-tête et pied de
  // page le temps de l'affichage (voir LandingVente.jsx / App.jsx). Dépend
  // de `produit` entier (pas juste `.unlisted`) pour couvrir aussi le
  // changement de couleur (choisirCouleur, plus bas), qui recharge une
  // autre fiche sans jamais redéclencher l'effet ci-dessus (clé `slug`
  // inchangée par design, pour éviter le flash de rechargement de page).
  useEffect(() => { onLandingDetectee?.(!!produit?.unlisted); }, [produit, onLandingDetectee]);

  // Changer de couleur ne doit PAS recharger la page : c'est un choix au même
  // titre que la taille, pas une nouvelle fiche à part. On met juste à jour
  // l'affichage avec les données de l'autre couleur (déjà connues via les
  // pastilles) et on aligne l'adresse SANS navigation React Router — sinon
  // l'effet ci-dessus se redéclenche et redonne le flash "page qui recharge"
  // que ce changement doit justement éviter.
  const [changementCouleur, setChangementCouleur] = useState(false);
  async function choisirCouleur(c) {
    if (!c || c.slug === produit?.slug || changementCouleur) return;
    setChangementCouleur(true);
    try {
      const p = await chargerProduit(c.slug);
      if (!p) return;
      setProduit(p);
      setTaille(tailleParDefaut(p));
      setPhotoActive(0);
      window.history.replaceState(null, '', `/product/${c.slug}/`);
      // Nouvelle couleur : remonter jusqu'à la photo (en tête du carrousel)
      // pour voir tout de suite la couleur choisie.
      requestAnimationFrame(() => {
        const el = carouselRef.current;
        if (!el) return;
        el.scrollTo({ left: 0 });
        const entete = document.querySelector('header')?.offsetHeight || 0;
        const y = el.getBoundingClientRect().top + window.scrollY - entete - 8;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      });
    } finally {
      setChangementCouleur(false);
    }
  }

  useSeo(produit ? {
    titre: `${produit.name} – ${Number(produit.price || 0).toLocaleString('fr-MA')} DH | Victoury Maroc`,
    description: `${produit.name} — ${produit.description || 'Ensemble sport femme'}. Livraison partout au Maroc, paiement à la livraison.`,
    chemin: produit.unlisted ? undefined : `/product/${produit.slug}/`,
    image: produit.images?.[0]?.url,
    jsonLd: produit.unlisted ? null : jsonLdProduit(produit),
  } : {}, [produit?.id, produit?.price]);

  if (chargement) return <div className="max-w-7xl mx-auto px-6 py-24 animate-pulse"><div className="h-96 bg-gray-100" /></div>;
  if (!produit) return <p className="max-w-7xl mx-auto px-6 py-24 text-center text-sm text-gray-400">{t('produitIntrouvable')}</p>;

  // Toutes les tailles sont montrées : une pointure absente laisse croire
  // qu'elle n'a jamais existé, quand elle est seulement épuisée pour l'instant.
  // Le client la voit, comprend qu'elle reviendra, et choisit parmi les autres.
  const tailles = produit.sizes || [];
  // La vidéo (si réglée) ouvre la galerie — c'est ce que le client voit en
  // premier en arrivant sur la fiche, avant même la 1ère photo.
  const photos = [
    ...(produit.video_url ? [{ url: '', video: produit.video_url }] : []),
    ...(produit.images?.length ? produit.images : [{ url: '' }]),
  ];
  // Photo réelle cochée dans /store : flèche « voir la photo réelle » tant
  // qu'on n'y est pas, et pastille sur la photo elle-même.
  const indexReelle = photos.findIndex(img => img.url && estReelle(img.alt));
  const promo = produit.compare_at > produit.price;
  // Même règle que CarteProduit.jsx : épuisé seulement si des tailles sont
  // réglées et qu'aucune n'a de stock.
  const epuise = tailles.length > 0 && !tailles.some(s => s.stock > 0);
  // Règles globales + celles ciblant justement la collection de ce produit.
  const paliers = paliersEffectifs(remises, produit.collection_id);
  const stockTaille = tailles.find(s => s.size === taille)?.stock;
  // Réservation (réglée dans /store/produits) : les tailles épuisées restent
  // commandables, avec la date d'arrivage annoncée.
  // `resa` : le produit se réserve (auto ou date fixe). `dateResa` : date
  // d'arrivage annoncée pour la taille choisie (en automatique, propre à
  // chaque taille : jour de rupture + 5 jours), sinon la plus proche des
  // tailles épuisées.
  const resa = reservationProduit(reglages?.precommandes, produit.id);
  const reserveTaille = resa && !!taille && !(stockTaille > 0);
  const dateResa = !resa ? null
    : reserveTaille ? reservationTaille(reglages?.precommandes, produit.id, taille, ruptures)
    : tailles.filter(s => !(s.stock > 0)).map(s => reservationTaille(reglages?.precommandes, produit.id, s.size, ruptures)).filter(Boolean).sort()[0] || null;

  // "Non listé" : page de vente longue dédiée à une pub, pas la fiche
  // produit classique (grille 2 colonnes, comparaison avec d'autres
  // articles) — voir le champ du formulaire admin dans ProduitForm.jsx.
  if (produit.unlisted) {
    return (
      <>
      <LandingVente
        onGuideTailles={() => setGuideOuvert(true)}
        produit={produit} photos={photos} taille={taille} setTaille={setTaille}
        tailles={tailles} stockTaille={stockTaille} promo={promo} theme={theme}
        lignes={lignes} reglages={reglages} onQuantite={onQuantite} onRetirer={onRetirer} onVider={onVider}
        onAjouterAuPanier={() => {
          onAjouter({
            slug: produit.slug, name: produit.name, price: produit.price,
            size: taille, color: produit.color_name, image: produit.images?.[0]?.url,
            stock: stockTaille, collectionId: produit.collection_id,
          }, { ouvrirTiroir: false });
        }}
      />
      {guideOuvert && (
        <GuideTailles onFermer={() => setGuideOuvert(false)} tailles={tailles} onChoisir={setTaille}
          imageAdmin={theme?.guideTailles?.active ? theme?.guideTailles?.image : ''}
          grille={theme?.guideTailles?.grille} />
      )}
      </>
    );
  }

  // Le prix affiché pour la sélection "achetés ensemble" doit tenir compte
  // de la même remise par quantité que le panier lui appliquerait (ex.
  // "-20% dès le 2ᵉ article") — annoncer la somme brute des deux prix
  // promettrait un total plus élevé que ce que le client paiera vraiment.
  const partenaireBundle = produitsLies[0];
  const remiseBundle = (inclurePartenaire && partenaireBundle)
    ? remiseQuantiteGroupee(
        [{ price: produit.price, qty: 1, collectionId: produit.collection_id },
         { price: partenaireBundle.price, qty: 1, collectionId: partenaireBundle.collection_id }],
        remises,
      )
    : 0;
  const totalBrutBundle = produit.price + (inclurePartenaire && partenaireBundle ? partenaireBundle.price : 0);
  const totalBundle = totalBrutBundle - remiseBundle;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      {/* Grid à deux colonnes ISOLÉ dans son propre conteneur : les avis et
          les produits similaires (ci-dessous) n'y sont plus des enfants
          "col-span-full" — les mélanger aux mêmes pistes de grille que la
          colonne prix (lg:sticky) la laissait rester épinglée à l'écran,
          à mi-largeur, pendant que ces sections pleine largeur défilaient
          "derrière" elle — un effet de superposition, pas un vrai bug de
          positionnement, mais qui rendait la page illisible. */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
      {/* Même carousel (une photo à la fois, flèches + vignettes) sur mobile
          ET sur bureau — l'empilement vertical de toutes les photos sur
          grand écran donnait une colonne bien plus haute que le reste de la
          fiche, sans rien montrer de plus qu'un défilement. */}
      <div>
        <div className="relative">
          {/* Fixe par-dessus le carrousel entier (pas remis dans chaque
              diapositive) : reste en place quel que soit la photo affichée. */}
          {epuise && !resa && (
            <div className="absolute inset-0 z-10 bg-black/10 grid place-items-center pointer-events-none">
              <span className="border-2 border-red-600 text-red-600 font-extrabold uppercase tracking-wider bg-white/80 -rotate-[18deg] whitespace-nowrap text-base px-5 py-1.5">
                {t('epuiseTampon')}
              </span>
            </div>
          )}
          {epuise && resa && (
            <span className="absolute top-3 start-3 z-10 pointer-events-none bg-amber-500 text-white text-[11px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-sm shadow">
              {ar ? 'حجز مسبق' : 'Précommande'}
            </span>
          )}
          <div
            ref={carouselRef}
            onScroll={(e) => {
              const largeur = e.currentTarget.clientWidth;
              if (largeur > 0) setPhotoActive(Math.round(e.currentTarget.scrollLeft / largeur));
            }}
            className="flex overflow-x-auto snap-x snap-mandatory gap-2
                      [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {photos.map((img, i) => (
              <div key={i} className="aspect-square overflow-hidden shrink-0 w-full snap-center" style={{ background: '#D8D8D5' }}>
                {img.video
                  ? <video src={img.video} className="w-full h-full object-contain" controls playsInline
                      preload={i === photoActive ? 'auto' : 'none'} />
                  : img.url
                  // Seule la 1ère photo (déjà visible à l'ouverture de la fiche) charge
                  // tout de suite en pleine résolution — les suivantes ne se
                  // téléchargent qu'une fois atteintes par le défilement horizontal :
                  // sans ce lazy, toutes les photos de la fiche (parfois 5-6) partaient
                  // d'un coup au chargement, même celles jamais vues.
                  // object-contain (pas object-cover) : une photo qui n'est pas déjà
                  // carrée montrait ses bords rognés pour remplir le carré — la photo
                  // entière reste visible ici, quitte à laisser une bande de fond
                  // au-dessus/dessous ou de chaque côté. Ce fond est le même gris que
                  // le studio des photos produits (plutôt que bg-sand, crème) : la
                  // bande se fond dans la photo au lieu de trancher avec elle.
                  // Sur téléphone : la version 960 px (« -hero », créée à chaque
                  // dépôt de photo) au lieu de l'originale 1600 px — ~100 Kio
                  // de moins sur la photo principale (PageSpeed : LCP).
                  // Photo ancienne sans cette version : retour à l'originale.
                  ? <picture className="block w-full h-full">
                      <source media="(max-width: 1023px)" srcSet={miniatureHero(img.url)} />
                      <img src={img.url} alt={altPropre(img.alt) || produit.name} className="w-full h-full object-contain cursor-zoom-in"
                        loading={i === 0 ? 'eager' : 'lazy'} fetchpriority={i === 0 ? 'high' : undefined}
                        onError={(e) => { const el = e.currentTarget; if (el.dataset.repli) return; el.dataset.repli = '1';
                          el.parentElement?.querySelectorAll('source').forEach(x => x.remove()); el.src = img.url; }}
                        onClick={() => { setZoomNiveau(1); setZoomOuvert(true); }} />
                    </picture>
                  : <div className="w-full h-full grid place-items-center text-gray-300 text-xs">{t('photoAVenir')}</div>}
              </div>
            ))}
          </div>
          {indexReelle >= 0 && photoActive === indexReelle && (
            <span className="absolute top-3 end-3 z-10 pointer-events-none bg-white/95 text-ink text-[11px] font-semibold px-2.5 py-1 rounded-full shadow">
              📸 {ar ? 'صورة حقيقية' : 'Photo réelle'}
            </span>
          )}
          {indexReelle >= 0 && photoActive !== indexReelle && (
            <button type="button" onClick={() => irVersPhoto(indexReelle, photos.length)}
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 whitespace-nowrap bg-black/80 text-white text-xs font-bold ps-3 pe-2 py-2 rounded-full shadow-lg ring-1 ring-white/70">
              📸 {ar ? 'شوفي الصورة الحقيقية' : 'Voir la photo réelle'}
              {indexReelle > photoActive
                ? <ChevronRight size={16} className="animate-pulse" />
                : <ChevronLeft size={16} className="animate-pulse" />}
            </button>
          )}
          {photos.length > 1 && (
            <>
              {photoActive > 0 && (
                <button onClick={() => irVersPhoto(photoActive - 1, photos.length)} aria-label="Photo précédente"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 shadow grid place-items-center text-ink">
                  <ChevronLeft size={18} />
                </button>
              )}
              {photoActive < photos.length - 1 && (
                <button onClick={() => irVersPhoto(photoActive + 1, photos.length)} aria-label="Photo suivante"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 shadow grid place-items-center text-ink">
                  <ChevronRight size={18} />
                </button>
              )}
            </>
          )}
        </div>
        {/* Vignettes cliquables sous la photo : passé quelques photos, des
            points ne disent plus laquelle est laquelle, la vignette montre
            directement l'image visée. */}
        {photos.length > 1 && (
          <div className="flex gap-1.5 mt-2.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {photos.map((img, i) => (
              <button key={i} onClick={() => irVersPhoto(i, photos.length)} aria-label={`Photo ${i + 1}`}
                className={`relative shrink-0 w-12 h-12 bg-sand overflow-hidden border-2 transition-colors ${
                  i === photoActive ? 'border-ink' : 'border-transparent'
                }`}>
                {/* Vignette 48px : la miniature (500px) suffit largement, pas la photo
                    pleine résolution (jusqu'à 1600px) juste pour ce petit carré. */}
                {img.video ? (
                  <div className="w-full h-full bg-ink grid place-items-center">
                    <Play size={16} className="text-white fill-white" />
                  </div>
                ) : img.url && (
                  <img src={miniature(img.url)} onError={(e) => surErreurMiniature(e, img.url)} alt="" loading="lazy" className="w-full h-full object-cover" />
                )}
                {i === indexReelle && (
                  <span className="absolute bottom-0 inset-x-0 bg-black/75 text-white text-[8px] leading-3 text-center">📸</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-xl tracking-wide">{produit.name}</h1>
        </div>
        <ResumeAvis productId={produit.id} />
        {produit.is_bestseller && (
          <p className="mt-2 inline-flex items-center bg-gradient-to-r from-amber-500 to-red-500 text-white
                        text-[10px] font-bold tracking-wide uppercase px-2.5 py-1 rounded-sm">
            {t('meilleureVente')}
          </p>
        )}
        <p className="mt-2">
          {/* bdi + marge logique (ms-3, "début de ligne" — pas ml-3) : sans
              ça, en arabe (RTL), le prix barré se collait au nouveau prix,
              la marge physique tombant du mauvais côté visuel. */}
          <bdi><span className="text-lg">{fmtPrix(produit.price, lang)}</span></bdi>
          {/* Le prix barré doit sauter aux yeux : c'est lui qui vend la
              réduction, un gris discret le rendait presque invisible. */}
          {promo && <bdi><span className="ms-3 text-sm text-red-500 line-through">{fmtPrix(produit.compare_at, lang)}</span></bdi>}
        </p>
        {paliers?.length > 0 && (
          <p className="mt-2 inline-flex items-center gap-1.5 bg-red-50 text-red-600 text-sm font-semibold px-3 py-1.5 rounded-full">
            {(() => {
              const { brutAffiche: brut, total } = prixLot(produit.price, paliers, paliers[0].rang);
              return offreLot(paliers[0].rang, fmtMontant(total, lang), fmtMontant(brut, lang), fmtMontant(Math.round(total - Number(produit.price || 0)), lang));
            })()}
          </p>
        )}

        {couleurs.length > 1 && (
          <div className="mt-6">
            <p className="text-[11px] tracking-widest uppercase text-gray-500">
              {t('couleur')} : <span className="text-ink">{produit.color_name}</span>
            </p>
            {/* Grandes pastilles rondes sur une ligne qui défile, un trait
                sous la couleur affichée. */}
            <div className="flex gap-2.5 mt-3 pb-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {couleurs.map(c => (
                <button key={c.id} type="button" onClick={() => choisirCouleur(c)} disabled={changementCouleur}
                  title={c.color_name} aria-label={c.color_name}
                  className="shrink-0 flex flex-col items-center gap-1.5 disabled:opacity-60">
                  <span className={`block w-8 h-8 rounded-full ring-1 ${c.slug === produit.slug ? 'ring-ink ring-offset-2' : 'ring-black/10'}`}
                    style={{ background: c.color_hex || '#e5e5e5' }} />
                  <span className={`block h-[3px] w-5 rounded-full ${c.slug === produit.slug ? 'bg-orange-500' : 'bg-transparent'}`} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* dir explicite : sans lui la rangée de tailles (et tout le bloc
            "achetés ensemble" plus bas) restait toujours de gauche à droite
            même en arabe — S en tête à gauche au lieu de démarrer à droite
            comme le reste de la page en RTL. */}
        <div className="mt-6" dir={ar ? 'rtl' : 'ltr'} data-cache-whatsapp>
          <div className="flex items-center justify-between">
            <p className="text-[13px] tracking-normal text-ink font-medium">{t('tailleLabel')}</p>
            {/* Réglé (photo + activation) depuis /store/edit-theme — absent
                tant que l'admin n'a rien déposé, pour ne jamais afficher un
                lien mort. */}
            {(produitAvecGrille(tailles, theme?.guideTailles?.grille) || (theme?.guideTailles?.active && theme?.guideTailles?.image)) && (
              <button type="button" onClick={() => setGuideOuvert(true)}
                className="text-[12px] font-medium underline text-ink hover:opacity-70">
                📏 {t('guideTailles')}
              </button>
            )}
          </div>
          {/* Réglable depuis /store/theme : la grille convient à un choix
              court (S…XL), la liste à un choix long comme des pointures. */}
          {/* Grille : toutes les tailles sur UNE ligne (colonnes égales), même à 7 tailles sur téléphone. */}
          {/* Cases carrées (6 par ligne), taille épuisée barrée en diagonale. */}
          <div className={theme?.produitAffichageTailles === 'liste' ? 'flex flex-col gap-2 mt-3 max-w-xs' : 'grid grid-cols-6 gap-2 mt-3 max-w-md'}>
            {tailles.length === 0 && <p className="text-sm text-gray-400">{t('epuise')}</p>}
            {tailles.map(s => {
              // Épuisée mais réservable : même bouton qu'une taille en stock,
              // sans la croix rouge, avec une mention "حجز" en dessous.
              const reservable = !(s.stock > 0) && !!resa;
              const epuisee = !(s.stock > 0) && !resa;
              const liste = theme?.produitAffichageTailles === 'liste';
              return (
                <button key={s.size} type="button" disabled={epuisee}
                  onClick={() => setTaille(s.size)}
                  title={epuisee ? t('epuise') : undefined}
                  className={`${liste ? 'w-full flex items-center justify-between px-3 py-2.5 text-sm' : 'min-w-0 aspect-square flex flex-col items-center justify-center text-sm sm:text-base'} border transition-colors relative
                    ${epuisee
                      ? `border-gray-200 cursor-not-allowed ${liste ? 'text-ink' : 'text-gray-300'}`
                      : taille === s.size ? 'border-ink bg-ink text-white' : 'border-gray-300 text-ink hover:border-ink'}`}>
                  {s.size}
                  {reservable && (
                    <span className={`${liste ? '' : 'block'} text-[10px] leading-tight ${taille === s.size ? 'text-amber-300' : 'text-amber-600'}`}>
                      {ar ? 'حجز' : 'Résa'}
                    </span>
                  )}
                  {liste && epuisee && <span className="text-xs text-red-500">{t('epuise')}</span>}
                  {/* Une croix au-dessus du chiffre : le chiffre reste lisible,
                      la croix rouge dit à elle seule qu'il n'est pas disponible. */}
                  {!liste && epuisee && (
                    <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 w-full h-full text-red-500">
                      <line x1="0" y1="100" x2="100" y2="0" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
          {/* Stock réel (pas un chiffre inventé) : seulement quand il est
              bas, pour créer une vraie urgence sans jamais mentir au client
              — un stock confortable n'affiche rien du tout. */}
          {taille && stockTaille > 0 && stockTaille <= 5 && (
            <p className="mt-2 text-xs font-medium text-red-600">
              {ar ? `⚡ غير ${stockTaille} قطع متبقية من هاد المقاس!` : `⚡ Plus que ${stockTaille} en stock dans cette taille !`}
            </p>
          )}
          {resa && dateResa && (epuise || reserveTaille) && (
            <div className={`mt-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 text-xs text-amber-900 leading-relaxed ${ar ? 'text-right' : 'text-left'}`}>
              <p className="font-semibold">
                {ar ? `🚚 السلعة فالطريق — متوفرة ابتداءً من ${dateDispo(dateResa, true)}` : `⏳ Arrivage en cours — disponible le ${dateDispo(dateResa)}`}
              </p>
              <p className="mt-0.5">
                {ar
                  ? 'نتواصلو معاك نأكدو معاك الطلب. احجزي دابا بلا ما تخلصي حتى حاجة.'
                  : 'Nous vous contacterons pour confirmer votre commande. Réservez dès maintenant sans rien payer.'}
              </p>
            </div>
          )}
        </div>

        {/* Achat direct uniquement : ajoute au panier puis ouvre tout de
            suite le formulaire de commande, sans passer par le tiroir du
            panier — un visiteur venu d'une pub pour UN seul article n'a
            rien à décider de plus, chaque clic/étape en trop est une
            occasion de partir sans jamais commander. L'ancien bouton
            "Ajouter au panier" (sans passer commande tout de suite) a été
            retiré : un seul bouton, un seul geste. */}
        <div className="mt-7">
          <button
            disabled={!taille}
            onClick={() => {
              onAjouter({
                slug: produit.slug, name: produit.name, price: produit.price,
                size: taille, color: produit.color_name, image: produit.images?.[0]?.url,
                stock: stockTaille, collectionId: produit.collection_id,
                ...(reserveTaille && dateResa ? { precommande: dateResa } : {}),
              // Pas de tiroir panier : la commande s'ouvre directement, et le
              // tiroir restait affiché derrière une fois la fenêtre fermée.
              }, { ouvrirTiroir: false });
              onAchatRapide?.();
            }}
            data-cache-whatsapp
            className="w-full bg-orange-600 hover:bg-orange-700 text-white py-4 text-sm font-semibold tracking-widest uppercase
                       disabled:bg-gray-200 disabled:text-gray-400 disabled:animate-none transition-colors shadow-lg shadow-orange-600/30"
            style={taille ? { animation: 'bouton-pulse 1.8s ease-in-out infinite' } : undefined}>
            {!taille ? t('choisirTaille') : reserveTaille ? (ar ? 'احجزي دابا' : 'Réserver maintenant') : t('acheterMaintenant')}
          </button>
          {/* Le doute qui bloque un achat ("elle va vraiment aller avec quoi ?",
              "le délai c'est combien ?") se règle en une question — sans ce
              bouton juste sous le geste d'achat, il faudrait déjà avoir
              repéré la bulle flottante en bas d'écran, un pas de plus qu'un
              client hésitant ne fait pas toujours. Bandeau pleine largeur
              (plutôt qu'une icône étroite à côté du bouton d'achat) : demandé
              tel quel, sur le modèle d'un exemple fourni. */}
          {numeroWhatsApp(theme?.footer?.contacts?.whatsapp) && (
            <a href={`https://wa.me/${numeroWhatsApp(theme.footer.contacts.whatsapp)}?text=${encodeURIComponent(
                (ar ? 'السلام، عندي سؤال على ' : "Bonjour, j'ai une question sur ") + produit.name + lignePromoWhatsApp(ar))}`}
              target="_blank" rel="noreferrer"
              className="mt-2.5 block bg-[#25D366] hover:brightness-95 text-white rounded-lg shadow-lg shadow-green-600/20 transition-all py-3 px-4 text-center">
              <span className="flex items-center justify-center gap-2 font-bold text-sm">
                <IconeWhatsApp size={20} />
                {ar ? 'اضغط هنا للتواصل معنا' : 'Cliquez ici pour nous contacter'}
              </span>
              <span className="block mt-1 text-[11px] text-white/90 font-normal">
                {ar ? 'خدمة العملاء مستعدين لخدمتك على الفور من خلال الواتساب' : 'Notre service client vous répond immédiatement sur WhatsApp'}
              </span>
            </a>
          )}
          <CarrouselProduits produits={similaires} ar={ar} titre={t('produitsSimilaires')} />
        </div>

        <GarantiesGrid />

        {/* Suggestion "achetés ensemble" : un seul autre article de la même
            collection, pas une liste — l'objectif est un ajout rapide, pas
            un second parcours de choix. Si la remise par quantité (paliers)
            s'applique à cette collection, le total tient déjà compte du prix
            réduit du 2e article, pour ne pas annoncer un total inexact. */}
        {produit.sizes?.some(s => s.stock > 0) && produitsLies[0] && (
          <div className="mt-7 border border-gray-200 rounded-xl p-4" dir={ar ? 'rtl' : 'ltr'}>
            <p className="text-[11px] tracking-widest uppercase text-gray-500">{t('achetezEnsemble')}</p>
            <div className="mt-3 flex items-center gap-3">
              <label className="flex items-center gap-3 cursor-pointer flex-1 min-w-0">
                <input type="checkbox" checked={inclurePartenaire}
                  onChange={e => setInclurePartenaire(e.target.checked)} className="w-4 h-4 shrink-0" />
                <div className="w-12 h-14 bg-sand shrink-0 overflow-hidden rounded">
                  {produitsLies[0].images?.[0]?.url && (
                    <img src={miniature(produitsLies[0].images[0].url)} onError={(e) => surErreurMiniature(e, produitsLies[0].images[0].url)}
                      alt="" loading="lazy" className="w-full h-full object-cover" />
                  )}
                </div>
                <div className={`min-w-0 ${ar ? 'text-right' : 'text-left'}`}>
                  <p className="text-sm text-gray-800 truncate">{produitsLies[0].name}</p>
                  <p className="text-xs text-gray-500">{fmtPrix(produitsLies[0].price, lang)}</p>
                </div>
              </label>
            </div>
            <button type="button" disabled={!taille || (inclurePartenaire && !tailleBundle)}
              onClick={() => {
                onAjouter({
                  slug: produit.slug, name: produit.name, price: produit.price,
                  size: taille, color: produit.color_name, image: produit.images?.[0]?.url,
                  stock: stockTaille, collectionId: produit.collection_id,
                });
                if (inclurePartenaire) {
                  const partenaire = produitsLies[0];
                  onAjouter({
                    slug: partenaire.slug, name: partenaire.name, price: partenaire.price,
                    size: tailleBundle, color: partenaire.color_name, image: partenaire.images?.[0]?.url,
                    stock: partenaire.sizes?.find(s => s.size === tailleBundle)?.stock, collectionId: partenaire.collection_id,
                  });
                }
              }}
              className="mt-3 w-full border border-ink text-ink py-3 text-xs tracking-widest uppercase
                         disabled:border-gray-200 disabled:text-gray-400 transition-colors">
              {/* "Ajouter... pour X seulement au lieu de Y" plutôt que
                  "Ajouter... — Y X" (prix barré puis nouveau prix) : la
                  phrase dit explicitement l'économie, plus vendeur qu'un
                  simple rapprochement de deux prix. bdi isole chaque prix
                  (chiffres + devise, toujours de gauche à droite) du sens
                  de lecture de la phrase — sans lui, l'algorithme bidi
                  mélangeait l'ordre des mots en arabe. La devise en toutes
                  lettres ("درهم") évite en plus le sigle latin "DH", qui se
                  lit dans l'autre sens au milieu d'un mot arabe. */}
              {/* dir explicite sur toute la phrase : sans lui, un retour à la
                  ligne (bouton étroit) pouvait faire remonter le DERNIER
                  morceau logique (le prix barré) sur la PREMIÈRE ligne
                  visuelle en arabe — l'algorithme bidi appliqué ligne par
                  ligne, pas à la phrase entière. Prix remisé en gras : c'est
                  lui qui doit sauter aux yeux, pas le prix barré. */}
              <span dir={ar ? 'rtl' : 'ltr'}>
                {t('ajouterLaSelection')} {t('pourSeulement')}{' '}
                <bdi className="font-bold">{fmtPrix(totalBundle, lang)}</bdi>{' '}
                {remiseBundle > 0 ? (
                  <>
                    {t('seulement')} {t('auLieuDe')}{' '}
                    <bdi><span className="line-through text-red-500 font-normal">{fmtPrix(totalBrutBundle, lang)}</span></bdi>
                  </>
                ) : t('seulement')}
              </span>
            </button>
          </div>
        )}

        {/* whitespace-pre-line : les retours à la ligne tapés dans la description
            (listes, sections) s'affichent tels quels au lieu d'un seul bloc. */}
        {produit.description && <p dir="auto" className="mt-6 text-sm text-gray-600 leading-relaxed whitespace-pre-line">{produit.description}</p>}
        <div className="mt-8">
          <Accordeon titre={t('detailsProduit')}>{produit.details}</Accordeon>
          {/* Vêtements à tailles S…3XL (ensembles de sport) : fiche d'entretien. */}
          {produitAvecGrille(tailles, theme?.guideTailles?.grille) && (
            <Accordeon titre={ar ? '🧺 طريقة الغسيل' : '🧺 Entretien'}><FicheEntretien ar={ar} /></Accordeon>
          )}
          <Accordeon titre={t('livraisonTitre')}>{t('livraisonTexte')}</Accordeon>
        </div>
      </div>
      </div>

      <AvisProduit productId={produit.id} />

      {/* « Produits similaires » : affichés en carrousel sous le bouton
          WhatsApp (CarrouselProduits), plus en grille en bas de page. */}

      {guideOuvert && (
        <GuideTailles onFermer={() => setGuideOuvert(false)} tailles={tailles} onChoisir={setTaille}
          imageAdmin={theme?.guideTailles?.active ? theme?.guideTailles?.image : ''}
          grille={theme?.guideTailles?.grille} />
      )}

      {/* Zoom plein écran sur la photo active — tap la photo pour entrer,
          la croix (ou en dehors, ou un second tap) pour sortir. */}
      {zoomOuvert && photos[photoActive]?.url && (
        <div className="fixed inset-0 bg-black z-50 overflow-auto" onClick={() => setZoomOuvert(false)}>
          <button onClick={() => setZoomOuvert(false)} aria-label="Fermer"
            className="fixed top-4 right-4 z-10 w-10 h-10 rounded-full bg-white/90 grid place-items-center">
            <X size={20} className="text-ink" />
          </button>
          <div className="min-h-full flex items-center justify-center p-4">
            <img src={photos[photoActive].url} alt={altPropre(photos[photoActive].alt) || produit.name}
              onClick={(e) => { e.stopPropagation(); setZoomNiveau(z => (z === 1 ? 2.5 : 1)); }}
              style={{ transform: `scale(${zoomNiveau})`, transition: 'transform 0.2s' }}
              className="max-w-full max-h-full object-contain cursor-zoom-in" />
          </div>
        </div>
      )}
    </div>
  );
}
