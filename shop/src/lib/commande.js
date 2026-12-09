/* Envoi d'une commande.
 *
 * Elle s'écrit dans la table `orders` de l'application : dès la validation, la
 * vente apparaît dans « À Confirmer », avec son client, ses articles et son
 * prix. Rien à synchroniser, rien qui puisse rester en route — c'est ce qui
 * tombait en panne quand une boutique tierce servait d'intermédiaire.
 */

/* Préfixe réservé aux commandes du site. Il les distingue de VICT (saisies à
   la main) et de WC (ancienne boutique), et les règles de la base n'acceptent
   d'un visiteur que des identifiants de cette forme. */
import { noteReservation, infoReservation } from './precommande.js';

const PREFIXE = 'VS-';

/** Identifiant lisible, date et heure de la commande en clair — VS-030926-093712
    (JJMMAA-HHMMSS) plutôt qu'une suite de chiffres qui ne dit rien : on lit
    directement quand la commande est passée, sans ouvrir la fiche. Toujours
    sous le préfixe VS- : c'est le seul que la base accepte d'un visiteur
    (voir schema.sql). Un chiffre aléatoire en bout de code : deux commandes
    à la même seconde restent rarissimes en pratique (un visiteur à la fois
    passe commande), ce chiffre n'est qu'un garde-fou minimal. */
export function nouvelId(now = new Date(), alea = Math.random) {
  const p = (n, l = 2) => String(n).padStart(l, '0');
  const date = `${p(now.getDate())}${p(now.getMonth() + 1)}${p(now.getFullYear() % 100)}`;
  const heure = `${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  const r = Math.floor(alea() * 10);
  return `${PREFIXE}${date}-${heure}${r}`;
}

/* Horodatage au format de l'application : « JJ/MM/AAAA HH:MM:SS ». Un format
   différent se lirait mal partout ailleurs — factures, historiques, exports. */
export function horodatage(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/* Numéro marocain ramené à sa forme locale : le client l'écrit comme il veut,
   le livreur a besoin d'une seule forme. */
export function normaliserTelephone(tel) {
  /* Chiffres seulement : un numéro copié depuis WhatsApp ou les contacts
     arrive avec des caractères invisibles (tiret insécable « ‑ », marques de
     direction U+202A–U+202E, espaces fines) que l'ancien filtre laissait
     passer — « +212 666‑411455 » était refusé. Les chiffres arabes (٠-٩) sont
     convertis. */
  let s = String(tel || '')
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06F0))
    .replace(/\D/g, '')
    // « +212 06… » : beaucoup gardent le 0 après l'indicatif — on l'enlève.
    .replace(/^(00212|212)0?/, '0');
  if (/^[5-7]\d{8}$/.test(s)) s = '0' + s;
  return s;
}

export const telephoneValide = (tel) => /^0[5-7]\d{8}$/.test(normaliserTelephone(tel));

/* wa.me exige le format international SANS le 0 initial (2126XXXXXXXX) — un
   numéro local (06XXXXXXXX) ou mal saisi donne un lien mort ("numéro non
   valide"). Vide si le numéro n'est de toute façon pas un mobile marocain
   correct, plutôt que d'envoyer wa.me vers un lien cassé. */
export function numeroWhatsApp(tel) {
  const local = normaliserTelephone(tel);
  return /^0[5-7]\d{8}$/.test(local) ? '212' + local.slice(1) : '';
}

/** Ce qui manque pour que la commande puisse partir. */
export function champsManquants(form, lignes) {
  const manque = [];
  if (!String(form.nom || '').trim()) manque.push('nom');
  if (!telephoneValide(form.telephone)) manque.push('telephone');
  if (!String(form.ville || '').trim()) manque.push('ville');
  if (!String(form.adresse || '').trim()) manque.push('adresse');
  if (!lignes?.length) manque.push('panier');
  return manque;
}

/* La commande n'a pas de colonne à elle pour la source de la visite : plutôt
   que modifier le schéma de la table de l'application (partagée avec tout le
   reste du système), l'information se glisse dans `recipient`, un champ déjà
   libre — sans toucher à rien de ce que l'application attend par ailleurs. */

/** La commande telle qu'elle sera écrite en base. */
export function construireCommande(form, lignes, total, now = new Date(), id = nouvelId(), meta = {}) {
  const ts = horodatage(now);
  const produits = lignes.map(l => ({ name: l.name, size: l.size || '', qty: l.qty || 1 }));
  return {
    id,
    recipient: {
      name: String(form.nom || '').trim(),
      phone: normaliserTelephone(form.telephone),
      city: String(form.ville || '').trim(),
      address: String(form.adresse || '').trim(),
      email: String(form.email || '').trim() || undefined,
      // Livreur habituel : Ozon Express (modifiable dans l'application).
      delivery: 'Ozon Express',
      source: meta.source || undefined,
      // Réservation : tenue hors de « À Confirmer » jusqu'à l'arrivage.
      reservation: infoReservation(lignes) || undefined,
    },
    // `product` reste la première ligne : toute l'application le lit ainsi.
    product: produits[0] || null,
    products: produits,
    price: total,
    status: 'nouveau',
    note: ['Commande du site', noteReservation(lignes)].filter(Boolean).join('\n'),
    date_added: ts,
    date_updated: ts,
    validated: false,
    echange: false,
    report_date: null,
    note_livraison: '',
    tracking_number: null,
    is_deleted: false,
  };
}
