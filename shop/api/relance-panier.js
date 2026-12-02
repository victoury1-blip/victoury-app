// « Envoyer à confirmer » un panier abandonné (/store → Paniers abandonnés).
// Réservé à un administrateur de la boutique (vérifié par is_shop_admin()
// avec SON jeton) ; la commande et la baisse de stock sont écrites ici avec
// la clé de service — plus jamais avec la clé anon depuis le navigateur.
import { getUser } from './_auth.js';
import { insererCommande, baisserStock } from './_ecritureServeur.js';

async function estAdmin(url, anon, jeton) {
  try {
    const r = await fetch(`${url}/rest/v1/rpc/is_shop_admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: `Bearer ${jeton}` },
      body: '{}',
    });
    return r.ok && (await r.json()) === true;
  } catch { return false; }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' });
  const url = process.env.VITE_SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) return res.status(503).json({ error: 'Configuration serveur manquante' });
  if (!(await getUser(req))) return res.status(401).json({ error: 'Non autorisé' });
  const jeton = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!(await estAdmin(url, anon, jeton))) return res.status(403).json({ error: 'Réservé aux administrateurs' });

  const { commande, stock } = req.body || {};
  if (!commande?.id || !String(commande.id).startsWith('VS-')) return res.status(400).json({ error: 'Commande invalide' });
  // Toujours une commande neuve, jamais un statut ou un drapeau imposé.
  const propre = { ...commande, status: 'nouveau', validated: false, is_deleted: false };
  const r = await insererCommande(url, propre);
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    return res.status(502).json({ error: `Enregistrement impossible (${r.status}) ${t.slice(0, 120)}` });
  }
  await Promise.all((Array.isArray(stock) ? stock : []).slice(0, 30).map(l => baisserStock(url, l)));
  res.status(200).json({ ok: true, id: propre.id });
}
