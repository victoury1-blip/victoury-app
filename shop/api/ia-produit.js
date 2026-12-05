// « Créer avec l'IA » (/store → Ajouter un produit) : à partir de la photo du
// produit et de son prix, Claude propose le nom, la couleur, la description,
// les points forts, la collection et les tailles. L'admin relit, ajuste et
// enregistre — rien n'est publié automatiquement.
// Jamais d'avis clients inventés : les avis viennent des vrais clients.
// Variable Vercel requise : ANTHROPIC_API_KEY (projet du site).
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { getUser } from './_auth.js';
import { rateLimited } from './_rateLimit.js';

const Fiche = z.object({
  name: z.string(),
  color_name: z.string(),
  color_hex: z.string(),
  description: z.string(),
  details: z.array(z.string()),
  collection: z.string(),
  tailles: z.array(z.string()),
  nom_image: z.string(),
});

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
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Non autorisé' });
  const jeton = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!(await estAdmin(url, anon, jeton))) return res.status(403).json({ error: 'Réservé aux administrateurs' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: 'ANTHROPIC_API_KEY manquante dans Vercel (projet du site)' });
  if (rateLimited(`ia-produit:${user.id}`, 20, 60 * 60_000)) return res.status(429).json({ error: 'Trop de demandes, réessayez dans un moment' });

  const { imageUrl, prix, indice, collections, couleursGroupe } = req.body || {};
  if (!/^https:\/\//.test(String(imageUrl || ''))) return res.status(400).json({ error: 'Photo du produit requise (lien https)' });

  const consignes = `Tu crées la fiche d'un produit pour Victoury, boutique marocaine de vêtements de sport pour femmes (ensembles sport, ensembles hijab sport, robes), paiement à la livraison.
Regarde la photo et rédige en FRANÇAIS simple et vendeur, sans exagération ni promesse invérifiable :
- name : « Ensemble Sport <Couleur> » ou « Ensemble Hijab Sport <Couleur> » selon le modèle (style des noms existants), sinon un nom court du même style.
- color_name : la couleur en un ou deux mots (ex. Noir, Bordeaux, Kaki, Bleu marine, Chocolat). color_hex : sa couleur en #rrggbb, d'après la photo.
- description : 2 à 3 phrases (matière apparente, coupe, pour quelles occasions). Ne cite aucune matière que la photo ne permet pas de voir, dis plutôt « tissu fluide et extensible » si c'est visible.
- details : 4 à 6 points forts courts, un par ligne, commençant par une majuscule, sans emoji.
- collection : choisis exactement un nom dans cette liste : ${JSON.stringify(collections || [])} (chaîne vide si aucun ne convient).
- tailles : la grille habituelle ["S","M","L","XL","XXL","3XL"] sauf si le produit est clairement une taille unique (["Unique"]).
- nom_image : texte alternatif court de la photo (ex. « Ensemble sport bordeaux, veste zippée et pantalon »).
${couleursGroupe?.length ? `Couleurs déjà existantes de ce modèle : ${couleursGroupe.join(', ')}.` : ''}
${indice ? `Indication de la boutique : ${String(indice).slice(0, 300)}` : ''}
Prix de vente : ${Number(prix) || 'non précisé'} DH (ne l'écris pas dans la description).`;

  const client = new Anthropic();
  try {
    const r = await client.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      output_config: { effort: 'low', format: zodOutputFormat(Fiche) },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'url', url: imageUrl } },
          { type: 'text', text: consignes },
        ],
      }],
    });
    if (r.stop_reason === 'refusal' || !r.parsed_output) return res.status(422).json({ error: 'Fiche impossible à générer pour cette photo' });
    return res.status(200).json({ ok: true, fiche: r.parsed_output });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return res.status(503).json({ error: 'Clé ANTHROPIC_API_KEY refusée' });
    if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: 'Service IA occupé, réessayez' });
    if (e instanceof Anthropic.APIError) return res.status(502).json({ error: `Service IA : ${e.status}` });
    return res.status(500).json({ error: 'Erreur serveur' });
  }
}
