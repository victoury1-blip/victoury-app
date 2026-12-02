// Écritures « sensibles » de la boutique faites UNIQUEMENT côté serveur, avec
// la clé de service (jamais envoyée au navigateur) : création de commande et
// baisse du stock. Ainsi la base peut refuser ces écritures au public (anon) —
// sinon n'importe qui, avec la clé anon visible dans le site, pouvait insérer
// une commande à 1 DH ou vider le stock en appelant Supabase directement.
// Repli sur la clé anon tant que SUPABASE_SERVICE_ROLE_KEY n'est pas définie,
// pour ne jamais casser la prise de commande pendant la transition.
// (Fichier préfixé « _ » : importable mais non exposé comme route.)

function cleEcriture() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
}

export async function insererCommande(url, commande) {
  const key = cleEcriture();
  return fetch(`${url}/rest/v1/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}`, Prefer: 'return=minimal' },
    body: JSON.stringify(commande),
  });
}

export function baisserStock(url, { slug, size, qty }) {
  const key = cleEcriture();
  const q = Math.max(1, Math.floor(Number(qty) || 1));
  return fetch(`${url}/rest/v1/rpc/shop_decrement_stock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify({ p_slug: slug, p_size: size || '', p_qty: q }),
  }).catch(() => {});
}
