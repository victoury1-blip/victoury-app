/* Appel à l'API Ozon Express — d'abord via notre serveur (/api/ozon), qui
 * ajoute la clé API lui-même : elle ne passe alors pas par le navigateur.
 *
 * Ozon refuse parfois les serveurs hébergés hors du Maroc (réponse 403 de
 * leur pare-feu). Dans ce cas, et seulement dans ce cas, repli sur l'appel
 * direct depuis le navigateur avec la clé enregistrée dans Paramètres →
 * Ozon Express — comme avant — pour que la livraison ne s'arrête jamais.
 *
 * Même usage qu'un fetch : ozonFetch('tracking', { body: FormData | objet, signal })
 * renvoie une Response (status et JSON d'Ozon relayés tels quels).
 * Client Supabase chargé à la demande : les modules qui importent celui-ci
 * restent testables sans configuration Supabase. */
const GET = new Set(['tarifs', 'prices']);
let serveurBloque = false; // mémorisé pour la session : évite un aller-retour inutile

async function configLocale() {
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem('auzone_config') || '{}'); } catch { /* vide */ }
  if (!cfg.customerId || !cfg.apiKey) {
    try {
      const { cloudGet } = await import('./cloudSettings');
      const r = await cloudGet('auzone_config');
      if (r?.customerId && r?.apiKey) cfg = r;
    } catch { /* hors ligne */ }
  }
  return cfg.customerId && cfg.apiKey ? cfg : null;
}

async function direct(action, fields, signal) {
  const cfg = await configLocale();
  if (!cfg) return new Response(JSON.stringify({ error: 'Ozon non configuré (Paramètres → Ozon Express)' }), { status: 503 });
  const base = `https://api.ozonexpress.ma/customers/${cfg.customerId}/${cfg.apiKey}`;
  if (GET.has(action)) return fetch(`${base}/${action}`, { signal });
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) form.append(k, String(v));
  return fetch(`${base}/${action}`, { method: 'POST', body: form, signal });
}

export async function ozonFetch(action, { body, signal } = {}) {
  const fields = typeof FormData !== 'undefined' && body instanceof FormData ? Object.fromEntries(body.entries()) : (body || {});
  if (!serveurBloque) {
    try {
      const { supabase } = await import('./supabase');
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/ozon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({ action, fields }),
        signal,
      });
      if (res.status !== 403 && res.status !== 502) return res;
      serveurBloque = true;
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
    }
  }
  return direct(action, fields, signal);
}
