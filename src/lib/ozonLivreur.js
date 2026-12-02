import { cloudGet, cloudSet } from './cloudSettings';
import { normalizePhone, samePhone } from './phoneUtils';
import { ozonDpPayload } from './ozonDp';

/* Récupère le livreur Ozon (nom + téléphone) d'une commande, SANS ouvrir la
 * fenêtre « Livraison » 🚚 — même logique que DeliveryStatusModal :
 *  - interroge /tracking et /parcel-info d'Ozon pour chaque code connu ;
 *  - lit le livreur dans les commentaires de l'historique ;
 *  - ne l'enregistre QUE si le téléphone du colis Ozon est bien celui du
 *    client (sinon on enverrait le livreur d'une autre commande).
 * Renvoie { ok: true, name, phone } ou { ok: false, raison }. */

/** Extrait nom / téléphone du livreur des commentaires d'historique Ozon. */
export function livreurDepuisHistorique(histList) {
  let name = '';
  let phone = '';
  for (const h of histList || []) {
    const c = String(h?.COMMENT || '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    const phoneM = c.match(/T[ée]l[ée]phone\s*:?\s*(0[0-9]{9})/i) || c.match(/(0[5-7][0-9]{8})/);
    if (phoneM) phone = phoneM[1].trim();
    const nameM = c.match(/Livreur\s*:?\s*([A-Za-zÀ-ÿ؀-ۿ][A-Za-zÀ-ÿ؀-ۿ .'-]*?)\s*(?=[,;(]|T[ée]l|\d|$)/i);
    if (nameM && nameM[1].trim()) name = nameM[1].trim();
  }
  return { name, phone };
}

async function configOzon() {
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem('auzone_config') || '{}'); } catch { /* vide */ }
  if (!cfg.customerId || !cfg.apiKey) {
    try {
      const remote = await cloudGet('auzone_config');
      if (remote?.customerId && remote?.apiKey) {
        cfg = remote;
        localStorage.setItem('auzone_config', JSON.stringify(remote));
      }
    } catch { /* hors ligne */ }
  }
  return cfg.customerId && cfg.apiKey ? cfg : null;
}

export async function recupererLivreurOzon(order) {
  const cfg = await configOzon();
  if (!cfg) return { ok: false, raison: 'Configuration Ozon manquante (Paramètres)' };
  const base = `https://api.ozonexpress.ma/customers/${cfg.customerId}/${cfg.apiKey}`;
  const tns = [...new Set([order.trackingNumber, order.ozoneTracking, order.id].filter(Boolean))];
  let colisTrouve = false;

  for (const tn of tns) {
    try {
      const form = () => { const f = new FormData(); f.append('tracking-number', tn); return f; };
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 10000);
      const [trackRes, infoRes] = await Promise.all([
        fetch(`${base}/tracking`, { method: 'POST', body: form(), signal: ac.signal }),
        fetch(`${base}/parcel-info`, { method: 'POST', body: form(), signal: ac.signal }),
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
