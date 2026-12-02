// Relais vers l'API Ozon Express : la clé API reste ICI, côté serveur, et
// n'est plus jamais envoyée au navigateur (avant, elle voyageait dans l'URL
// de chaque appel, lisible par tout compte connecté et dans les journaux).
//
// Clé lue dans les variables Vercel OZON_CUSTOMER_ID / OZON_API_KEY ; tant
// qu'elles ne sont pas définies, repli sur l'ancienne config enregistrée dans
// la table `settings` (clé `auzone_config`), lue avec la clé de service.
//
// POST { action, fields } — action limitée à la liste ci-dessous.

import { getUser } from './_auth.js';
import { rateLimited } from './_rateLimit.js';

const ACTIONS_POST = new Set(['tracking', 'parcel-info', 'add-parcel']);
const ACTIONS_GET = new Set(['tarifs', 'prices']);

let cacheCfg = null; // { customerId, apiKey, at }

async function configOzon() {
  if (process.env.OZON_CUSTOMER_ID && process.env.OZON_API_KEY) {
    return { customerId: process.env.OZON_CUSTOMER_ID, apiKey: process.env.OZON_API_KEY };
  }
  if (cacheCfg && Date.now() - cacheCfg.at < 5 * 60_000) return cacheCfg;
  const url = process.env.VITE_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) return null;
  try {
    const r = await fetch(`${url}/rest/v1/settings?key=eq.auzone_config&select=value`, {
      headers: { apikey: cle, Authorization: `Bearer ${cle}` },
    });
    if (!r.ok) return null;
    for (const row of await r.json()) {
      let v = row.value;
      if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
      if (v?.customerId && v?.apiKey) {
        cacheCfg = { customerId: String(v.customerId), apiKey: String(v.apiKey), at: Date.now() };
        return cacheCfg;
      }
    }
  } catch { /* indisponible */ }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' });
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Non autorisé' });
  // Large : la synchro automatique interroge ~30 colis × 2 appels par minute.
  if (rateLimited(`ozon:${user.id}`, 400, 60_000)) return res.status(429).json({ error: 'Trop de requêtes' });

  const { action, fields } = req.body || {};
  if (!ACTIONS_POST.has(action) && !ACTIONS_GET.has(action)) return res.status(400).json({ error: 'Action inconnue' });

  const cfg = await configOzon();
  if (!cfg) return res.status(503).json({ error: 'Ozon non configuré' });
  const base = `https://api.ozonexpress.ma/customers/${encodeURIComponent(cfg.customerId)}/${encodeURIComponent(cfg.apiKey)}`;

  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 15000);
  try {
    let r;
    if (ACTIONS_GET.has(action)) {
      r = await fetch(`${base}/${action}`, { signal: ac.signal });
    } else {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields && typeof fields === 'object' ? fields : {})) {
        if (v !== undefined && v !== null) form.append(String(k).slice(0, 60), String(v).slice(0, 5000));
      }
      r = await fetch(`${base}/${action}`, { method: 'POST', body: form, signal: ac.signal });
    }
    const texte = await r.text();
    res.status(r.status).setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
    return res.send(texte);
  } catch (e) {
    return res.status(502).json({ error: e.name === 'AbortError' ? 'Ozon ne répond pas' : 'Ozon injoignable' });
  } finally {
    clearTimeout(t);
  }
}
