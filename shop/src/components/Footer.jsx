import React from 'react';
import { Link } from 'react-router-dom';
import { Instagram, Facebook, Phone, Mail } from 'lucide-react';
import Wordmark from './Wordmark';
import { IconeWhatsApp, IconeTikTok, IconeVisa, IconeMastercard, IconePayPal } from './icons';
import { numeroWhatsApp } from '../lib/commande';
import { useLang } from '../lib/i18n';

/* Pied de page — description, contact et mentions viennent de /store/theme.
   Les listes sont vides par défaut plutôt que pré-remplies d'une marque qui
   n'est pas la vôtre : rien n'apparaît tant que l'administration n'a rien réglé. */
export default function Footer({ theme, collections, pret }) {
  const { t, lang } = useLang();
  const f = theme?.footer || {};
  // Libellé arabe optionnel (labelAr) réglé à côté du français dans
  // /store/theme : sans lui (lien pas encore traduit), on retombe sur le
  // français plutôt que de laisser un lien vide.
  const libelle = (it) => (lang === 'ar' && it.labelAr) ? it.labelAr : it.label;
  const liens = (titre, items) => items?.length > 0 && (
    <div className="text-center">
      <h3 className="text-base uppercase tracking-widest opacity-60 mb-3.5 font-medium">{titre}</h3>
      <ul className="space-y-3.5">
        {items.map((it, i) => (
          <li key={i}>
            {/^https?:\/\//.test(it.url)
              ? <a href={it.url} target="_blank" rel="noreferrer" className="text-lg opacity-90 hover:opacity-100">{libelle(it)}</a>
              : <Link to={it.url} className="text-lg opacity-90 hover:opacity-100">{libelle(it)}</Link>}
          </li>
        ))}
      </ul>
    </div>
  );

  // Une sélection propre à ce footer (/store/theme) prime ; sans elle, les
  // vraies catégories du site évitent une liste à retaper à la main.
  const categories = f.collections?.length
    ? f.collections
    : (collections || []).map(c => ({ label: c.name, url: `/product-category/${c.slug}/` }));

  const c = f.contacts || {};
  // Toujours affichées : même sans lien encore réglé, l'admin voit tout de
  // suite quelles icônes restent à compléter dans /store/theme.
  // Deux groupes distincts : les réseaux sociaux (Suivez-nous) et les moyens
  // de contact direct (Contact) — pas mêlés dans une même rangée.
  // Couleurs de marque plutôt que la couleur du thème — ce sont des logos
  // reconnaissables, les rendre monochromes les rend juste plus durs à repérer.
  const reseaux = [
    { cle: 'instagram', Icone: Instagram, href: c.instagram, couleur: '#E4405F' },
    { cle: 'tiktok', Icone: IconeTikTok, href: c.tiktok, couleur: '#25F4EE' },
    { cle: 'facebook', Icone: Facebook, href: c.facebook, couleur: '#1877F2' },
  ];
  const contactsDirects = [
    { cle: 'whatsapp', Icone: IconeWhatsApp, href: numeroWhatsApp(c.whatsapp) ? `https://wa.me/${numeroWhatsApp(c.whatsapp)}` : '', couleur: '#25D366' },
    { cle: 'appel', Icone: Phone, href: c.appel ? `tel:${c.appel}` : '', couleur: '#34B7F1' },
    { cle: 'email', Icone: Mail, href: c.email ? `mailto:${c.email}` : '', couleur: '#EA4335' },
  ];
  const rangeeIcones = (items) => (
    <div className="flex justify-center gap-6">
      {items.map(({ cle, Icone, href, couleur }) => (
        href
          ? <a key={cle} href={href} target="_blank" rel="noreferrer" style={{ color: couleur }} className="opacity-90 hover:opacity-100 transition-opacity"><Icone size={26} /></a>
          : <span key={cle} style={{ color: couleur }} className="opacity-30" title="Lien non réglé dans /store/theme"><Icone size={26} /></span>
      ))}
    </div>
  );

  return (
    // data-cache-whatsapp : la bulle WhatsApp se retire dès que le pied de page
    // arrive à l'écran (elle couvrait le copyright et les moyens de paiement).
    <footer data-cache-whatsapp className="mt-10 border-t border-gray-100" style={{ background: f.couleurFond, color: f.couleurTexte }}>
      <div className="max-w-7xl mx-auto px-6 sm:px-8 py-12 grid grid-cols-2 gap-8 sm:gap-14 sm:grid-cols-3">
        <div className="col-span-2 sm:col-span-1 text-center flex flex-col items-center">
          {/* Le même logo qu'en haut de page — un texte "VICTOURY" générique
              ici contredirait le logo déposé dans /store/theme. Le fichier
              déposé est un texte noir sur fond blanc (pensé pour un header
              clair) : sur ce pied de page sombre, il est inversé (le fond
              blanc devient noir, le texte noir devient blanc) puis fondu en
              mode "screen" — sur un fond noir, cela revient à effacer le
              carré blanc et ne garder que le texte, sans image détourée. */}
          {/* Boîte de taille FIXE — hauteur ET largeur, dans tous les cas
              (texte de secours avant que /store/theme n'ait répondu, puis
              logo une fois arrivé) : une largeur seulement plafonnée
              (maxWidth) laissait encore la vraie largeur de la boîte se
              calculer une fois l'image chargée (son ratio n'est connu qu'à
              cet instant) — Lighthouse continuait de signaler l'image comme
              "de taille inconnue" et un décalage de mise en page (CLS),
              même avec la hauteur déjà fixe. Avec largeur ET hauteur figées,
              l'image est simplement contenue (object-contain) dans une
              boîte qui ne change jamais de taille, quel que soit son ratio
              réel. */}
          {f.description && (
            <p dir={lang === 'ar' ? 'rtl' : 'ltr'} className="mb-4 text-base opacity-70 leading-relaxed max-w-xs">{f.description}</p>
          )}
          <div className="-mt-3 flex items-center justify-center" style={{ height: (theme?.logoHauteur || 36) + 8, width: 160 }}>
            {theme?.logoUrl
              ? <img src={theme.logoUrl} alt="Victoury" width={160} height={(theme?.logoHauteur || 36) + 8}
                  className="w-full h-full object-contain"
                  style={{ filter: 'invert(1)', mixBlendMode: 'screen' }} />
              : <Wordmark style={{ color: '#fff', fontSize: ((theme?.logoHauteur || 36) + 8) * 0.7 }} />}
          </div>
          <div className="mt-7 flex gap-12 sm:gap-14">
            <div>
              <h3 className="text-base uppercase tracking-widest opacity-60 mb-3.5 font-medium">{t('suivezNous')}</h3>
              {rangeeIcones(reseaux)}
            </div>
            <div>
              <h3 className="text-base uppercase tracking-widest opacity-60 mb-3.5 font-medium">{t('contact')}</h3>
              {rangeeIcones(contactsDirects)}
              {c.email && (
                <a href={`mailto:${c.email}`} dir="ltr" className="block mt-3 text-sm opacity-80 hover:opacity-100 break-normal">
                  {/* Coupure propre avant « @ » si la colonne est étroite (et jamais au milieu du domaine). */}
                  {String(c.email).split('@')[0]}<wbr />{c.email.includes('@') ? '@' + String(c.email).split('@').slice(1).join('@') : ''}
                </a>
              )}
            </div>
          </div>
        </div>
        {/* Sur une vraie première visite (rien en cache — exactement un clic
            sur une pub), `categories`/`f.mentions` sont encore vides à cet
            instant, pas "vraiment vides" : Supabase n'a simplement pas
            encore répondu. Sans repère, ces deux colonnes étaient absentes
            au tout premier rendu puis apparaissaient d'un coup une fois la
            réponse arrivée — le plus gros décalage de mise en page (CLS)
            relevé sur les pages catégorie, où le pied de page est proche du
            haut de l'écran. Un squelette DE MÊME TAILLE tient leur place
            pendant l'attente, remplacé par le vrai contenu (ou rien, si
            l'admin n'a vraiment rien réglé) une fois `pret`. */}
        {pret ? (
          <>
            {liens(t('collections'), categories)}
            {liens(t('mentionsLegales'), f.mentions)}
          </>
        ) : (
          <>
            <div className="text-center animate-pulse">
              <div className="h-3.5 w-24 bg-white/10 rounded mx-auto" />
              <div className="mt-5 space-y-3.5">
                {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-4 w-20 bg-white/10 rounded mx-auto" />)}
              </div>
            </div>
            <div className="text-center animate-pulse">
              <div className="h-3.5 w-28 bg-white/10 rounded mx-auto" />
              <div className="mt-5 space-y-3.5">
                {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-4 w-24 bg-white/10 rounded mx-auto" />)}
              </div>
            </div>
          </>
        )}
      </div>
      <div className="border-t border-gray-200">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-sm opacity-50 text-center sm:text-left">
            © {new Date().getFullYear()} <strong className="font-semibold">VICTOURY</strong> — {lang === 'ar' ? 'جميع الحقوق محفوظة' : 'Tous droits réservés.'}
          </p>
          {/* Repères reconnaissables (silhouette Mastercard, "P" PayPal, VISA
              en italique) plutôt qu'une reproduction exacte des logos déposés
              — le message ("on accepte ces moyens") passe pareil. */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span className="border border-gray-300 rounded px-3 py-1.5 bg-white"><IconeVisa /></span>
            <span className="border border-gray-300 rounded px-3 py-1.5 bg-white"><IconeMastercard /></span>
            <span className="border border-gray-300 rounded px-3 py-1.5 bg-white"><IconePayPal /></span>
          </div>
        </div>
      </div>
    </footer>
  );
}
