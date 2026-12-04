// Plan du site pour Google (sitemap.xml) : accueil, collections et produits
// réellement en vente — généré à chaque demande depuis la base, donc
// toujours à jour sans rien faire. Servi sous /sitemap.xml (voir vercel.json).
const SITE = 'https://victoury-maroc.com';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default async function handler(req, res) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(503).send('Configuration manquante');
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  try {
    const [p, c] = await Promise.all([
      fetch(`${url}/rest/v1/shop_products?select=slug,unlisted,created_at,images:shop_product_images(url,position)&status=eq.Actif`, { headers }).then(r => r.json()),
      fetch(`${url}/rest/v1/shop_collections?select=slug`, { headers }).then(r => r.json()),
    ]);
    const entrees = [`<url><loc>${SITE}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`];
    for (const col of Array.isArray(c) ? c : []) {
      if (col?.slug) entrees.push(`<url><loc>${SITE}/product-category/${esc(col.slug)}/</loc><changefreq>daily</changefreq><priority>0.8</priority></url>`);
    }
    for (const prod of Array.isArray(p) ? p : []) {
      if (!prod?.slug || prod.unlisted) continue;
      const img = (prod.images || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]?.url;
      entrees.push(`<url><loc>${SITE}/product/${esc(prod.slug)}/</loc><changefreq>weekly</changefreq><priority>0.9</priority>${img ? `<image:image><image:loc>${esc(img)}</image:loc></image:image>` : ''}</url>`);
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
    return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${entrees.join('\n')}\n</urlset>`);
  } catch {
    return res.status(502).send('Erreur');
  }
}
