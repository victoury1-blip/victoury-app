/* Appel à l'API Ozon Express via notre serveur (/api/ozon), qui ajoute la clé
 * API lui-même : elle ne passe plus jamais par le navigateur.
 * Même usage qu'un fetch : ozonFetch('tracking', { body: FormData | objet, signal })
 * renvoie une Response (status et JSON d'Ozon relayés tels quels).
 * Client Supabase chargé à la demande : les modules qui importent celui-ci
 * restent testables sans configuration Supabase. */
export async function ozonFetch(action, { body, signal } = {}) {
  const fields = typeof FormData !== 'undefined' && body instanceof FormData ? Object.fromEntries(body.entries()) : (body || {});
  const { supabase } = await import('./supabase');
  const { data: { session } } = await supabase.auth.getSession();
  return fetch('/api/ozon', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify({ action, fields }),
    signal,
  });
}
