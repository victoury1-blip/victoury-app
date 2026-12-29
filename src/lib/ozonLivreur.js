import { cloudSet } from './cloudSettings';
import { ozonFetch } from './ozonApi';
import { normalizePhone, samePhone } from './phoneUtils';
import { ozonDpPayload } from './ozonDp';
import { nettoyerCommentaire } from './ozonEtape';

/* Récupère le livreur Ozon (nom + téléphone) d'une commande, SANS ouvrir la
 * fenêtre « Livraison » 🚚 — même logique que DeliveryStatusModal :
 *  - interroge /tracking et /parcel-info d'Ozon pour chaque code connu ;
 *  - lit le livreur dans les commentaires de l'historique ;
 *  - ne l'enregistre QUE si le téléphone du colis Ozon est bien celui du
 *    client (sinon on enverrait le livreur d'une autre commande).
 * Renvoie { ok: true, name, phone } ou { ok: false, raison }. */

/** Extrait nom / téléphone du livreur des commentaires d'historique Ozon. */
/** Numéro marocain dans un texte Ozon. Ozon l'écrit souvent avec des espaces
    (« Téléphone: 06 60 04 65 47 ») : l'ancienne recherche, qui voulait 10
    chiffres collés, ne le trouvait pas et le message partait sans numéro. */
export function telephoneDansTexte(c) {
  const RE = /(?:\+|00)?212[\s.-]?[5-7](?:[\s.-]?\d){8}|0[5-7](?:[\s.-]?\d){8}/;
  const apresLibelle = /T[ée]l[ée]phone\s*:?\s*(.*)$/i.exec(c)?.[1];
  const m = (apresLibelle && RE.exec(apresLibelle)) || RE.exec(c);
  if (!m) return '';
  const chiffres = m[0].replace(/\D/g, '');
  return chiffres.startsWith('212') ? '0' + chiffres.slice(3) : chiffres.startsWith('00212') ? '0' + chiffres.slice(5) : chiffres;
}

export function nettoyerTexteOzon(v) {
  // Même nettoyage que l'affichage (double échappement « &amp;lt; », &nbsp;…),
  // puis les espaces / tirets Unicode (insécables, ‑ –) deviennent normaux :
  // sinon « +212 694‑248425 » n'était pas reconnu comme un numéro.
  return nettoyerCommentaire(v)
    .replace(/&#160;|&#xa0;/gi, ' ')
    .replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, ' ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ').trim();
}

export function livreurDepuisHistorique(histList) {
  let name = '';
  let phone = '';
  for (const h of histList || []) {
    const c = nettoyerTexteOzon([h?.LIVREUR, h?.COMMENT].filter(Boolean).join(' | '));
    const tel = telephoneDansTexte(c);
    if (tel) phone = tel;
    const nameM = c.match(/Livreur\s*:?\s*([A-Za-zÀ-ÿ؀-ۿ][A-Za-zÀ-ÿ؀-ۿ .'-]*?)\s*(?=[,;(|]|T[ée]l|\d|$)/i);
    if (nameM && nameM[1].trim()) name = nameM[1].trim();
  }
  return { name, phone };
}


export async function recupererLivreurOzon(order) {
  const tns = [...new Set([order.trackingNumber, order.ozoneTracking, order.id].filter(Boolean))];
  let colisTrouve = false;

  for (const tn of tns) {
    try {
      const form = () => { const f = new FormData(); f.append('tracking-number', tn); return f; };
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 10000);
      const [trackRes, infoRes] = await Promise.all([
        ozonFetch('tracking', { body: form(), signal: ac.signal }),
        ozonFetch('parcel-info', { body: form(), signal: ac.signal }),
      ]);
      clearTimeout(t);
      const trackJson = trackRes.ok ? await trackRes.json() : null;
      const infoJson = infoRes.ok ? await infoRes.json() : null;
      const track = trackJson ? (trackJson.TRACKING || trackJson) : {};
      const parcel = infoJson ? (infoJson['PARCEL-INFO'] || infoJson) : {};
      if ((track.RESULT || '').toUpperCase() === 'ERROR' && (parcel.RESULT || '').toUpperCase() === 'ERROR') continue;
      const infos = parcel.INFOS || parcel;
      const histRaw = track.HISTORY || track['PARCEL-HISTORY'] || track.history || {};
      const histList = Array.isArray(histRaw) ? histRaw : Object.values(histRaw);
      if (!histList.length && !infos['PARCEL-STATUS'] && !infos.STATUS) continue;
      colisTrouve = true;

      const ozPhone = normalizePhone(infos.PHONE || infos['RECIPIENT-PHONE']);
      if (!samePhone(ozPhone, normalizePhone(order.recipient?.phone))) {
        return { ok: false, raison: `Le colis ${tn} chez Ozon n'est pas au numéro de ce client — ouvrez Livraison 🚚 pour vérifier` };
      }
      const { name, phone } = livreurDepuisHistorique(histList);
      if (!name && !phone) return { ok: false, raison: "Ozon n'a pas encore attribué de livreur à ce colis" };
      const realTn = infos['TRACKING-NUMBER'] || track['TRACKING-NUMBER'] || tn;
      const payload = ozonDpPayload(order, name, phone, [tn, realTn]);
      try {
        localStorage.setItem(`ozone_dp_${order.id}`, JSON.stringify(payload));
        cloudSet(`ozone_dp_${order.id}`, payload);
      } catch { /* quota */ }
      return { ok: true, name, phone };
    } catch { /* code suivant */ }
  }
  return { ok: false, raison: colisTrouve ? 'Livreur introuvable' : 'Colis introuvable chez Ozon' };
}
