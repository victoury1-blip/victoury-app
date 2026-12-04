import { useEffect } from 'react';

/* Titre, description, lien canonique, image de partage et données
 * structurées (JSON-LD) propres à chaque page — pour que Google affiche
 * « Ensemble Hijab Sport Beige – 260 DH » plutôt que « VICTOURY » partout. */
const SITE = 'https://victoury-maroc.com';
export const TITRE_DEFAUT = 'VICTOURY — Ensembles sport femme au Maroc';
export const DESCRIPTION_DEFAUT = 'Ensembles sport, hijab sport et robes. Livraison partout au Maroc, paiement à la livraison.';

function meta(attr, nom, contenu) {
  let el = document.head.querySelector(`meta[${attr}="${nom}"]`);
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, nom); document.head.appendChild(el); }
  el.setAttribute('content', contenu);
}

export function useSeo({ titre, description, chemin, image, jsonLd } = {}, deps = []) {
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const t = titre || TITRE_DEFAUT;
    const d = (description || DESCRIPTION_DEFAUT).replace(/\s+/g, ' ').trim().slice(0, 160);
    document.title = t;
    meta('name', 'description', d);
    meta('property', 'og:title', t);
    meta('property', 'og:description', d);
    if (image) meta('property', 'og:image', image);
    let canon = document.head.querySelector('link[rel="canonical"]');
    if (!canon) { canon = document.createElement('link'); canon.rel = 'canonical'; document.head.appendChild(canon); }
    canon.href = `${SITE}${chemin || location.pathname}`;
    let script = null;
    if (jsonLd) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.dataset.seo = '1';
      script.textContent = JSON.stringify(jsonLd);
      document.head.appendChild(script);
    }
    return () => { if (script) script.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Données « Product » pour Google (prix, disponibilité, image). */
export function jsonLdProduit(p) {
  const images = (p.images || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(i => i.url).filter(Boolean);
  const enStock = (p.sizes || []).some(s => s.stock > 0) || !(p.sizes || []).length;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    image: images.slice(0, 5),
    description: String(p.description || p.details || p.name).slice(0, 500),
    sku: p.slug,
    brand: { '@type': 'Brand', name: 'Victoury' },
    color: p.color_name || undefined,
    offers: {
      '@type': 'Offer',
      url: `${SITE}/product/${p.slug}/`,
      priceCurrency: 'MAD',
      price: Number(p.price) || 0,
      availability: enStock ? 'https://schema.org/InStock' : 'https://schema.org/PreOrder',
      itemCondition: 'https://schema.org/NewCondition',
    },
  };
}
