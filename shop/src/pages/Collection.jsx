import React, { useEffect, useRef, useState } from 'react';
import { useLang } from '../lib/i18n';
import { useParams } from 'react-router-dom';
import CarteProduit from '../components/CarteProduit';
import AvisClients from '../components/AvisClients';
import { chargerProduitsDeCollection, chargerAvis } from '../lib/catalog';

// Combien de fiches à la fois : le premier écran, puis un lot de plus à
// chaque défilement — un client qui scrolle 200 fiches d'un coup n'existe
// pas, mais tout charger sans jamais rien afficher progressivement fait
// paraître la page figée, sans le petit "ça continue à charger" des autres
// sites.
const LOT = 8;

export default function Collection({ theme, remises }) {
  const { slug } = useParams();
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [etat, setEtat] = useState({ chargement: true, collection: null, produits: [] });
  const [taille, setTaille] = useState('');
  const [avis, setAvis] = useState([]);
  const [chargementAvis, setChargementAvis] = useState(true);
  const [nbAffiches, setNbAffiches] = useState(LOT);
  const sentinelleRef = useRef(null);

  useEffect(() => {
    setEtat(e => ({ ...e, chargement: true }));
    setNbAffiches(LOT);
    chargerProduitsDeCollection(slug)
      .then(r => setEtat({ chargement: false, ...r }))
      .catch(() => setEtat({ chargement: false, collection: null, produits: [] }));
  }, [slug]);

  // Un changement de filtre taille repart du même petit lot — sinon une
  // sélection qui réduit la liste de 40 à 6 articles laisserait `nbAffiches`
  // à 32, sans effet visible ni logique.
  useEffect(() => { setNbAffiches(LOT); }, [taille]);

  useEffect(() => {
    const cible = sentinelleRef.current;
    if (!cible) return;
    const observateur = new IntersectionObserver(([entree]) => {
      if (entree.isIntersecting) setNbAffiches(n => n + LOT);
    }, { rootMargin: '600px' }); // avance l'appel avant que le bas ne soit visible — pas de blanc pendant le scroll
    observateur.observe(cible);
    return () => observateur.disconnect();
  }, [etat.produits, taille]);

  useEffect(() => { chargerAvis().then(setAvis).catch(() => {}).finally(() => setChargementAvis(false)); }, []);

  // Réglable depuis /store/theme : superflu quand la collection ne mélange
  // pas de tailles disparates.
  const filtreActif = theme?.collectionFiltreTaille !== false;
  const tailles = filtreActif
    ? [...new Set(etat.produits.flatMap(p => (p.sizes || []).filter(s => s.stock > 0).map(s => s.size)))]
    : [];
  const visibles = taille
    ? etat.produits.filter(p => (p.sizes || []).some(s => s.size === taille && s.stock > 0))
    : etat.produits;

  if (etat.chargement) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-10">
        {/* Suit d'assez près la hauteur d'une vraie CarteProduit (nom, avis,
            prix, badge remise — chacun avec sa propre marge/hauteur réservée
            en dessous) : un squelette qui ne mockait que l'image et une ligne
            de nom, bien plus bas qu'une carte réelle, faisait gonfler toute
            la grille d'un coup une fois les vraies fiches arrivées — la plus
            grosse cause de décalage de mise en page (CLS) relevée par
            PageSpeed sur cette page. */}
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="animate-pulse">
            <div className="bg-gray-100 aspect-[4/5] rounded-xl" />
            <div className="mt-1 h-[18px] bg-gray-100 w-2/3" />
            <div className="mt-1 h-[15px]" />
            <div className="mt-1 h-[20px] bg-gray-100 w-1/3" />
            <div className="mt-1 h-[20px]" />
          </div>
        ))}
      </div>
    );
  }

  if (!etat.collection) {
    return <p className="max-w-7xl mx-auto px-6 py-24 text-center text-sm text-gray-400">Cette collection n'existe pas.</p>;
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-lg tracking-[0.2em] uppercase">{etat.collection.name}</h1>
      </div>
      {/* Filtre taille en boutons (plus de menu déroulant) : un bandeau de la
          couleur du bandeau d'annonce, toutes les tailles visibles d'un coup,
          un seul tap pour filtrer. */}
      {tailles.length > 0 && (
        <div className="mt-4 rounded-lg px-3.5 py-3" dir={ar ? 'rtl' : 'ltr'}
          style={{ background: theme?.couleurAnnonceFond || '#111111' }}>
          <p className="text-sm font-semibold mb-2" style={{ color: theme?.couleurAnnonceTexte || '#ffffff' }}>
            {ar ? 'قلبي على المقاس ديالك' : 'Filtrer par taille'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {['', ...tailles].map(t => {
              const actif = taille === t;
              return (
                <button key={t || 'tout'} type="button" onClick={() => setTaille(t)}
                  aria-pressed={actif}
                  className={`min-w-[2.75rem] px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                    actif ? 'bg-black/35 text-white ring-1 ring-white/60' : 'bg-white text-ink hover:bg-gray-100'}`}>
                  {t || (ar ? 'الكل' : 'Tout')}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {etat.collection.description && (
        <p className="mt-3 text-sm text-gray-500 max-w-2xl">{etat.collection.description}</p>
      )}

      {visibles.length === 0 ? (
        <p className="py-24 text-center text-sm text-gray-400">Aucun article disponible dans cette taille.</p>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-10">
            {visibles.slice(0, nbAffiches).map((p, i) => <CarteProduit key={p.id} produit={p} remises={remises} prioritaire={i < 4} />)}
          </div>
          {/* Invisible : sert juste à détecter qu'on approche du bas pour
              afficher le lot suivant, sans bouton "voir plus" à cliquer. */}
          {nbAffiches < visibles.length && <div ref={sentinelleRef} className="h-1" />}
        </>
      )}

      <AvisClients avis={avis} chargement={chargementAvis} />
    </div>
  );
}
