import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Trash2, Upload, Plus, X, Image as ImageIcon, Sparkles, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { slugifier } from '../lib/slug';
import {
  listerProduits, enregistrerProduit, listerCollections, listerGroupes,
  enregistrerGroupe, remplacerTailles, remplacerImages, televerserPhoto, televerserVideo,
} from '../lib/admin';
import MediaPicker from './MediaPicker';
import { estReelle, avecMarque } from '../lib/photoReelle';
import { DELAI_AUTO, ajouterJours, aujourdhui } from '../lib/precommande';

const champ = 'w-full border border-gray-200 px-3 py-2.5 text-sm bg-white';
const label = 'block text-xs font-medium text-gray-500 mb-1.5';

/* Palette prête à l'emploi, comme les pastilles de Volcano : les teintes les
   plus courantes en habillement, pour ne pas ressaisir un code hexadécimal à
   chaque produit. */
const COULEURS_COURANTES = [
  { nom: 'Noir', hex: '#111111' }, { nom: 'Blanc', hex: '#f5f5f5' },
  { nom: 'Gris', hex: '#9ca3af' }, { nom: 'Gris foncé', hex: '#4b5563' },
  { nom: 'Bleu marine', hex: '#1e3a5f' }, { nom: 'Bleu', hex: '#2563eb' },
  { nom: 'Bleu ciel', hex: '#7dd3fc' }, { nom: 'Vert', hex: '#16a34a' },
  { nom: 'Kaki', hex: '#6b7c3f' }, { nom: 'Rouge', hex: '#dc2626' },
  { nom: 'Bordeaux', hex: '#7f1d1d' }, { nom: 'Rose', hex: '#f472b6' },
  { nom: 'Jaune', hex: '#facc15' }, { nom: 'Orange', hex: '#ea580c' },
  { nom: 'Marron', hex: '#78350f' }, { nom: 'Camel', hex: '#c19a6b' },
  { nom: 'Beige', hex: '#e8dcc8' },
];

const VIDE = {
  name: '', slug: '', description: '', details: '', price: '', compare_at: '',
  gender: 'Unisexe', status: 'Actif', collection_id: '', group_id: '',
  color_name: '', color_hex: '#000000', is_bestseller: false, video_url: '',
};

// Brouillon du produit en cours de création, pas encore enregistré —
// retrouver un formulaire vidé après être sorti copier un champ ailleurs
// (ex. un texte généré par l'assistant) forçait à tout retaper depuis le
// début. N'existe que pour "nouveau" : un produit déjà enregistré a sa vraie
// source de vérité en base, pas besoin de brouillon local.
const CLE_BROUILLON = 'victoury_produit_brouillon';
function lireBrouillon() {
  try { return JSON.parse(localStorage.getItem(CLE_BROUILLON) || 'null'); } catch { return null; }
}
function effacerBrouillon() {
  try { localStorage.removeItem(CLE_BROUILLON); } catch { /* quota */ }
}

export default function ProduitForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const nouveau = id === 'nouveau';
  const brouillon = nouveau ? lireBrouillon() : null;

  const [form, setForm] = useState(brouillon?.form || VIDE);
  const [tailles, setTailles] = useState(brouillon?.tailles || [{ size: '', stock: '' }]);
  const [images, setImages] = useState(brouillon?.images || [{ url: '', alt: '' }]);
  // Index de la photo dont on ouvre la médiathèque, ou null si fermée —
  // une seule à la fois, comme un input de fichier normal.
  const [bibliotheque, setBibliotheque] = useState(null);
  const [collections, setCollections] = useState([]);
  const [groupes, setGroupes] = useState([]);
  const [nouveauGroupe, setNouveauGroupe] = useState('');
  const [slugModifie, setSlugModifie] = useState(!nouveau || !!brouillon?.form?.slug);
  const [televerse, setTeleverse] = useState(false);
  const [enregistrement, setEnregistrement] = useState(false);
  const [erreur, setErreur] = useState('');
  // Réservation (précommande) : stockée à part, dans shop_settings — voir
  // src/lib/precommande.js pour la raison.
  // null (pas de réservation) | { auto: true, delai } | { date }.
  const [resa, setResa] = useState(null);

  useEffect(() => {
    listerCollections().then(setCollections).catch(() => {});
    listerGroupes().then(setGroupes).catch(() => {});
    if (nouveau) return;
    supabase.from('shop_settings').select('value').eq('key', 'precommandes').maybeSingle()
      .then(({ data }) => setResa(data?.value?.[id] || null));
    listerProduits().then(liste => {
      const p = liste.find(x => x.id === id);
      if (!p) return;
      setForm({
        name: p.name, slug: p.slug, description: p.description || '', details: p.details || '',
        price: p.price ?? '', compare_at: p.compare_at ?? '', gender: p.gender, status: p.status,
        collection_id: p.collection_id || '', group_id: p.group_id || '',
        color_name: p.color_name || '', color_hex: p.color_hex || '#000000',
        is_bestseller: p.is_bestseller || false, video_url: p.video_url || '',
      });
      setTailles(p.sizes?.length ? p.sizes.map(s => ({ size: s.size, stock: s.stock })) : [{ size: '', stock: '' }]);
      setImages(p.images?.length ? p.images.map(i => ({ url: i.url, alt: i.alt || '' })) : [{ url: '', alt: '' }]);
    }).catch(() => {});
  }, [id, nouveau]);

  // Brouillon réenregistré à CHAQUE changement (pas seulement en quittant la
  // page) : un onglet fermé par erreur, pas juste une navigation propre,
  // doit lui aussi laisser quelque chose à retrouver.
  useEffect(() => {
    if (!nouveau) return;
    try { localStorage.setItem(CLE_BROUILLON, JSON.stringify({ form, tailles, images })); } catch { /* quota */ }
  }, [nouveau, form, tailles, images]);

  const u = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const surNom = (v) => { u('name', v); if (!slugModifie) u('slug', slugifier(v)); };

  const majTaille = (i, k, v) => setTailles(t => t.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const ajouterTaille = () => setTailles(t => [...t, { size: '', stock: '' }]);
  const retirerTaille = (i) => setTailles(t => t.filter((_, j) => j !== i));

  const majImage = (i, v) => setImages(im => im.map((x, j) => (j === i ? { ...x, url: v } : x)));
  const ajouterImage = () => setImages(im => [...im, { url: '', alt: '' }]);
  const retirerImage = (i) => setImages(im => im.filter((_, j) => j !== i));

  async function surFichierVideo(fichier) {
    if (!fichier) return;
    setTeleverse(true);
    try {
      const url = await televerserVideo(fichier);
      u('video_url', url);
    } catch (e) {
      setErreur(e.message || "Envoi de la vidéo impossible");
    } finally {
      setTeleverse(false);
    }
  }

  async function surFichier(i, fichier) {
    if (!fichier) return;
    setTeleverse(true);
    try {
      const url = await televerserPhoto(fichier);
      majImage(i, url);
    } catch (e) {
      setErreur(e.message || 'Envoi de la photo impossible');
    } finally {
      setTeleverse(false);
    }
  }

  /* ✨ Créer avec l'IA : une photo + un prix → nom, couleur, description,
     points forts, collection et tailles pré-remplis. L'admin relit avant
     d'enregistrer ; les stocks restent à saisir. */
  const [ia, setIa] = useState({ ouvert: false, prix: '', indice: '', etat: '' });
  async function remplirAvecIa(fichier) {
    setIa(x => ({ ...x, etat: 'envoi' }));
    try {
      let imageUrl = images.find(im => im.url)?.url;
      if (fichier) {
        imageUrl = await televerserPhoto(fichier);
        setImages(im => (im.length && !im[0].url ? [{ ...im[0], url: imageUrl }, ...im.slice(1)] : [{ url: imageUrl, alt: '' }, ...im]));
      }
      if (!imageUrl) throw new Error('Ajoutez une photo du produit');
      setIa(x => ({ ...x, etat: 'ia' }));
      const { data: { session } } = await supabase.auth.getSession();
      const groupe = groupes.find(g => g.id === form.group_id);
      const r = await fetch('/api/ia-produit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({
          imageUrl, prix: ia.prix, indice: ia.indice,
          collections: collections.map(c => c.name),
          couleursGroupe: groupe?.name ? [groupe.name] : [],
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.fiche) throw new Error(j.error || `Erreur ${r.status}`);
      const f = j.fiche;
      const col = collections.find(c => c.name.toLowerCase() === String(f.collection || '').toLowerCase());
      setForm(x => ({
        ...x,
        name: f.name || x.name,
        slug: slugModifie ? x.slug : slugifier(f.name || x.name),
        price: ia.prix || x.price,
        description: f.description || x.description,
        details: (f.details || []).join('\n') || x.details,
        color_name: f.color_name || x.color_name,
        color_hex: /^#[0-9a-f]{6}$/i.test(f.color_hex || '') ? f.color_hex : x.color_hex,
        collection_id: col?.id || x.collection_id,
        gender: 'Femme',
      }));
      if (f.tailles?.length && !tailles.some(t => String(t.size).trim())) {
        setTailles(f.tailles.map(size => ({ size, stock: '' })));
      }
      if (f.nom_image) setImages(im => im.map((x, k) => (k === 0 && !x.alt ? { ...x, alt: f.nom_image } : x)));
      setIa(x => ({ ...x, etat: 'ok' }));
    } catch (e) {
      setIa(x => ({ ...x, etat: `Erreur : ${e.message}` }));
    }
  }

  async function creerGroupe() {
    if (!nouveauGroupe.trim()) return;
    const g = await enregistrerGroupe({ slug: slugifier(nouveauGroupe), name: nouveauGroupe.trim() });
    setGroupes(gs => [...gs, g]);
    u('group_id', g.id);
    setNouveauGroupe('');
  }

  // Relit la liste juste avant d'écrire : deux fiches enregistrées l'une après
  // l'autre ne doivent pas s'écraser leurs réservations.
  async function enregistrerReservation(productId, reglage) {
    const { data, error } = await supabase.from('shop_settings').select('value').eq('key', 'precommandes').maybeSingle();
    if (error) throw error;
    const liste = { ...(data?.value || {}) };
    if (reglage?.auto) liste[productId] = { auto: true, delai: Number(reglage.delai) > 0 ? Number(reglage.delai) : DELAI_AUTO };
    else if (reglage?.date) liste[productId] = { date: reglage.date };
    else if (liste[productId]) delete liste[productId];
    else return;
    const { error: e2 } = await supabase.from('shop_settings')
      .upsert({ key: 'precommandes', value: liste, updated_at: new Date().toISOString() });
    if (e2) throw e2;
  }

  async function enregistrer(e) {
    e.preventDefault();
    setErreur('');
    if (!form.name.trim() || !form.slug.trim() || !form.price) {
      setErreur('Nom, adresse et prix sont obligatoires.');
      return;
    }
    setEnregistrement(true);
    try {
      const payload = {
        ...(nouveau ? {} : { id }),
        name: form.name.trim(), slug: slugifier(form.slug),
        description: form.description || null, details: form.details || null,
        price: parseFloat(form.price) || 0, compare_at: form.compare_at ? parseFloat(form.compare_at) : null,
        gender: form.gender, status: form.status,
        collection_id: form.collection_id || null, group_id: form.group_id || null,
        color_name: form.color_name || null,
        // Code couleur gardé dès qu'une couleur est nommée (avant : seulement
        // avec un modèle relié, sinon perdu à l'enregistrement) — il sert aux
        // pastilles de couleur de la fiche produit.
        color_hex: (form.group_id || form.color_name) && /^#[0-9a-f]{6}$/i.test(form.color_hex || '') ? form.color_hex : null,
        is_bestseller: !!form.is_bestseller, video_url: form.video_url || null,
      };
      const p = await enregistrerProduit(payload);
      await remplacerTailles(p.id, tailles);
      await remplacerImages(p.id, images);
      await enregistrerReservation(p.id, resa);
      if (nouveau) effacerBrouillon();
      navigate('/store/produits');
    } catch (e) {
      // Une adresse déjà prise est l'échec le plus probable : le dire clairement.
      setErreur(String(e.message || '').includes('duplicate')
        ? "Cette adresse est déjà utilisée par un autre produit."
        : (e.message || 'Enregistrement impossible'));
    } finally {
      setEnregistrement(false);
    }
  }

  return (
    <form onSubmit={enregistrer} className="max-w-3xl">
      <h1 className="text-lg font-medium">{nouveau ? 'Ajouter un produit' : 'Modifier le produit'}</h1>

      <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50/60 p-4">
        {!ia.ouvert ? (
          <button type="button" onClick={() => setIa(x => ({ ...x, ouvert: true }))}
            className="flex items-center gap-2 text-sm font-medium text-violet-700">
            <Sparkles size={16} /> Remplir la fiche avec l'IA (photo + prix)
          </button>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-medium text-violet-800 flex items-center gap-2"><Sparkles size={16} /> Remplir avec l'IA</p>
            <p className="text-xs text-violet-700/80">Une photo nette du produit et le prix : nom, couleur, description, points forts, collection et tailles sont proposés. Relisez, ajoutez les stocks, puis enregistrez.</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <input value={ia.prix} onChange={e => setIa(x => ({ ...x, prix: e.target.value }))} type="number" placeholder="Prix (DH) — ex. 250" className={champ} />
              <input value={ia.indice} onChange={e => setIa(x => ({ ...x, indice: e.target.value }))} placeholder="Indication (facultatif) — ex. hijab, tissu épais" className={champ} />
            </div>
            <div className="flex flex-wrap gap-2">
              <label className={`px-3 py-2 text-xs rounded-lg bg-violet-600 text-white cursor-pointer flex items-center gap-1.5 ${ia.etat === 'envoi' || ia.etat === 'ia' ? 'opacity-50 pointer-events-none' : ''}`}>
                <Upload size={13} /> Choisir la photo et générer
                <input type="file" accept="image/*" hidden onChange={e => e.target.files?.[0] && remplirAvecIa(e.target.files[0])} />
              </label>
              {images.some(im => im.url) && (
                <button type="button" disabled={ia.etat === 'envoi' || ia.etat === 'ia'} onClick={() => remplirAvecIa(null)}
                  className="px-3 py-2 text-xs rounded-lg border border-violet-300 text-violet-700 disabled:opacity-50">
                  Générer avec la photo déjà ajoutée
                </button>
              )}
            </div>
            {(ia.etat === 'envoi' || ia.etat === 'ia') && (
              <p className="text-xs text-violet-700 flex items-center gap-1.5"><Loader2 size={13} className="animate-spin" /> {ia.etat === 'envoi' ? 'Envoi de la photo…' : "L'IA rédige la fiche (≈ 15 s)…"}</p>
            )}
            {ia.etat === 'ok' && <p className="text-xs text-emerald-700">✓ Fiche remplie — relisez les champs ci-dessous, saisissez les stocks, puis Enregistrer.</p>}
            {ia.etat.startsWith('Erreur') && <p className="text-xs text-red-600">{ia.etat}</p>}
          </div>
        )}
      </div>

      <div className="mt-6 space-y-5 bg-white border border-gray-200 rounded-xl p-6">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={label}>Nom *</label>
            <input value={form.name} onChange={e => surNom(e.target.value)} className={champ} />
          </div>
          <div>
            <label className={label}>Adresse (slug) *</label>
            <input value={form.slug} onChange={e => { setSlugModifie(true); u('slug', slugifier(e.target.value)); }} className={champ} />
            <p className="mt-1 text-[11px] text-gray-400">/product/{form.slug || '…'}/</p>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className={label}>Prix (DH) *</label>
            <input value={form.price} onChange={e => u('price', e.target.value)} type="number" min="0" step="0.01" className={champ} />
          </div>
          <div>
            <label className={label}>Prix barré <span className="text-gray-300">(optionnel)</span></label>
            <input value={form.compare_at} onChange={e => u('compare_at', e.target.value)} type="number" min="0" step="0.01" className={champ} />
          </div>
          <div>
            <label className={label}>Statut</label>
            <select value={form.status} onChange={e => u('status', e.target.value)} className={champ}>
              <option>Actif</option><option>Archivé</option><option>Brouillon</option>
            </select>
          </div>
        </div>

        {/* Réglé à la main : l'admin sait déjà quels modèles se vendent le
            mieux, pas besoin d'un calcul automatique sur l'historique des
            ventes. Affiché en badge sur la carte grille et la fiche produit. */}
        <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
          <input type="checkbox" checked={!!form.is_bestseller} onChange={e => u('is_bestseller', e.target.checked)}
            className="w-4 h-4" />
          Meilleure vente <span className="text-gray-400 text-xs">(affiche un badge sur la boutique)</span>
        </label>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={label}>Collection</label>
            <select value={form.collection_id} onChange={e => u('collection_id', e.target.value)} className={champ}>
              <option value="">— Aucune —</option>
              {collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className={label}>Genre</label>
            <select value={form.gender} onChange={e => u('gender', e.target.value)} className={champ}>
              <option>Unisexe</option><option>Homme</option><option>Femme</option><option>Enfant</option>
            </select>
          </div>
        </div>

        {/* Le groupe relie les couleurs d'un même modèle, pour les pastilles sur
            la fiche : chaque couleur reste un produit à part, photographié et
            vendu séparément. */}
        <div className="border-t border-gray-100 pt-5">
          <label className={label}>Couleur & modèle lié</label>

          {/* Pastilles prêtes à l'emploi, comme sur Volcano : un clic pose le nom
              ET la teinte — plus rapide qu'une saisie manuelle, et le nom reste
              modifiable ensuite pour une teinte qui n'y figure pas. */}
          <div className="flex flex-wrap gap-2">
            {COULEURS_COURANTES.map(c => (
              <button key={c.hex} type="button" title={c.nom}
                onClick={() => { u('color_name', c.nom); u('color_hex', c.hex); }}
                className={`w-8 h-8 rounded-full border-2 transition-transform hover:scale-110 ${
                  form.color_hex === c.hex ? 'border-ink' : 'border-gray-200'}`}
                style={{ background: c.hex }} />
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-4 mt-3">
            <input value={form.color_name} onChange={e => u('color_name', e.target.value)} placeholder="Nom de la couleur (ex. Noir)" className={champ} />
            {/* La couleur native (input type=color) n'affiche qu'un carré, sans
                aucun texte : impossible de relire le code choisi. Celle-ci
                garde le carré ET écrit le code hexadécimal en toutes lettres. */}
            <div className={`${champ} flex items-center gap-2 relative`}>
              <span className="w-6 h-6 rounded border border-gray-200 shrink-0" style={{ background: form.color_hex || '#000000' }} />
              <input value={form.color_hex} onChange={e => u('color_hex', e.target.value)} placeholder="#000000"
                className="flex-1 min-w-0 outline-none uppercase font-mono text-xs tracking-wide" />
              <input value={form.color_hex} onChange={e => u('color_hex', e.target.value)} type="color"
                className="absolute right-1 w-7 h-7 opacity-0 cursor-pointer" title="Choisir sur la palette" />
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <select value={form.group_id} onChange={e => u('group_id', e.target.value)} className={`${champ} flex-1`}>
              <option value="">— Pas lié à un modèle —</option>
              {groupes.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <input value={nouveauGroupe} onChange={e => setNouveauGroupe(e.target.value)} placeholder="Nouveau modèle"
              className={`${champ} w-40`} />
            <button type="button" onClick={creerGroupe} className="px-3 border border-gray-200 text-xs uppercase">Créer</button>
          </div>
        </div>

        <div className="border-t border-gray-100 pt-5">
          <label className={label}>Description</label>
          <textarea value={form.description} onChange={e => u('description', e.target.value)} rows={3} className={champ} />
          <label className={`${label} mt-3`}>Détails <span className="text-gray-300">(matière, entretien…)</span></label>
          <textarea value={form.details} onChange={e => u('details', e.target.value)} rows={3} className={champ} />
        </div>

        {/* Tailles et stock : c'est la taille qui porte le stock, pas le
            produit — une pointure épuisée doit disparaître seule de la fiche. */}
        <div className="border-t border-gray-100 pt-5">
          <label className={label}>Tailles & stock</label>
          <div className="space-y-2">
            {tailles.map((t, i) => {
              // Un stock à zéro ne doit jamais se confondre avec une ligne
              // ordinaire : c'est une taille qu'on ne peut PAS vendre, pas un
              // détail à repérer en plissant les yeux.
              const rupture = t.stock !== '' && Number(t.stock) === 0;
              return (
                <div key={i} className={`flex items-center gap-2 ${rupture ? 'bg-red-50 border border-red-200 rounded-lg px-2 py-1.5' : ''}`}>
                  <input value={t.size} onChange={e => majTaille(i, 'size', e.target.value)} placeholder="Taille (ex. 40)"
                    className={`${champ} w-28 ${rupture ? 'border-red-300' : ''}`} />
                  <input value={t.stock} onChange={e => majTaille(i, 'stock', e.target.value)} type="number" min="0" placeholder="Stock"
                    className={`${champ} w-28 ${rupture ? 'border-red-300 text-red-700 font-medium' : ''}`} />
                  {rupture && (
                    <span className="flex items-center gap-1 text-xs font-semibold text-red-600">
                      <X size={14} strokeWidth={3} /> Rupture de stock
                    </span>
                  )}
                  <button type="button" onClick={() => retirerTaille(i)} className="ml-auto px-2 text-gray-300 hover:text-red-500"><Trash2 size={16} /></button>
                </div>
              );
            })}
          </div>
          <button type="button" onClick={ajouterTaille} className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
            <Plus size={13} /> Ajouter une taille
          </button>

          {/* Réservation : les tailles à stock 0 restent commandables.
              Automatique (par défaut) : chaque taille qui s'épuise devient
              réservable toute seule, arrivage annoncé = jour de rupture +
              délai. Date fixe : toutes les tailles épuisées jusqu'à la date
              (incluse), puis le réglage s'éteint seul. */}
          <div className={`mt-4 rounded-lg border px-3 py-3 ${resa ? 'bg-amber-50 border-amber-200' : 'border-gray-200'}`}>
            <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
              <input type="checkbox" checked={!!resa} className="w-4 h-4"
                onChange={e => setResa(e.target.checked ? { auto: true, delai: DELAI_AUTO } : null)} />
              Réservation (précommande)
              <span className="text-gray-400 text-xs">— vendre les tailles en rupture avant l'arrivage</span>
            </label>
            {resa && (
              <div className="mt-2 space-y-2">
                <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                  <input type="radio" checked={!!resa.auto} onChange={() => setResa({ auto: true, delai: DELAI_AUTO })} />
                  Automatique : dès qu'une taille est épuisée, arrivage annoncé
                  <input type="number" min={1} max={60} value={resa.auto ? resa.delai ?? DELAI_AUTO : DELAI_AUTO} disabled={!resa.auto}
                    onChange={e => setResa({ auto: true, delai: e.target.value })}
                    className="w-14 border border-gray-200 px-1.5 py-1 text-sm bg-white" />
                  jours après la rupture
                </label>
                <label className="flex flex-wrap items-center gap-2 text-xs text-gray-700 cursor-pointer">
                  <input type="radio" checked={!resa.auto} onChange={() => setResa({ date: ajouterJours(aujourdhui(), DELAI_AUTO) })} />
                  Date fixe : arrivage prévu le
                  <input type="date" value={!resa.auto ? resa.date || '' : ''} disabled={!!resa.auto}
                    onChange={e => setResa({ date: e.target.value })}
                    className="border border-gray-200 px-2 py-1.5 text-sm bg-white disabled:opacity-50" />
                </label>
                <span className="block text-[11px] text-gray-500">
                  La fiche affiche « السلعة فالطريق — متوفرة ابتداءً من … » et la commande arrive avec « ⏳ RÉSERVATION » dans sa note.
                  {resa.auto ? ' Chaque taille a sa propre date ; une taille revenue en stock se vend normalement.' : ' Se désactive tout seul après cette date.'}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-gray-100 pt-5">
          <label className={label}>Vidéo (optionnelle — affichée en premier dans la galerie de la fiche produit)</label>
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 bg-sand shrink-0 grid place-items-center">
              {form.video_url ? <video src={form.video_url} className="w-full h-full object-cover" muted /> : <span className="text-[10px] text-gray-300">Aucune</span>}
            </div>
            <input value={form.video_url} onChange={e => u('video_url', e.target.value)} placeholder="URL de la vidéo" className={`${champ} flex-1`} />
            <label className="px-3 py-2.5 border border-gray-200 text-xs cursor-pointer flex items-center gap-1.5 shrink-0">
              <Upload size={13} /> Choisir
              <input type="file" accept="video/*" hidden onChange={e => surFichierVideo(e.target.files?.[0])} />
            </label>
            {form.video_url && (
              <button type="button" onClick={() => u('video_url', '')} className="text-gray-300 hover:text-red-500 shrink-0"><Trash2 size={16} /></button>
            )}
          </div>
        </div>

        <div className="border-t border-gray-100 pt-5">
          <label className={label}>Photos</label>
          <div className="space-y-3">
            {images.map((img, i) => {
              const reelle = estReelle(img.alt);
              return (
              <div key={i} className={`border rounded-xl p-3 ${reelle ? 'border-amber-300 bg-amber-50/40' : 'border-gray-200'}`}>
                <div className="flex items-center gap-3">
                  <a href={img.url || undefined} target="_blank" rel="noreferrer"
                    className="relative w-16 h-16 bg-sand shrink-0 rounded-lg overflow-hidden" title="Voir la photo en grand">
                    {img.url && <img src={img.url} alt="" className="w-full h-full object-cover" />}
                    {reelle && <span className="absolute bottom-0 inset-x-0 bg-amber-500 text-white text-[9px] font-bold text-center leading-4">📸 RÉELLE</span>}
                  </a>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-gray-700">Photo {i + 1}{i === 0 ? ' · principale' : ''}</p>
                    <input value={img.url} onChange={e => majImage(i, e.target.value)} placeholder="URL de la photo"
                      className={`${champ} w-full mt-1 !py-1.5 text-xs`} />
                  </div>
                  <button type="button" onClick={() => retirerImage(i)} aria-label="Supprimer la photo"
                    className="self-start text-gray-300 hover:text-red-500 shrink-0 p-1"><Trash2 size={16} /></button>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  <label className="py-2 border border-gray-200 rounded-lg text-xs cursor-pointer flex items-center justify-center gap-1.5 bg-white hover:bg-gray-50">
                    <Upload size={13} /> Choisir
                    <input type="file" accept="image/*" hidden onChange={e => surFichier(i, e.target.files?.[0])} />
                  </label>
                  {/* Réutiliser une photo déjà déposée (une autre couleur du
                      même modèle, par exemple) sans la re-déposer en double. */}
                  <button type="button" onClick={() => setBibliotheque(i)}
                    className="py-2 border border-gray-200 rounded-lg text-xs flex items-center justify-center gap-1.5 bg-white hover:bg-gray-50">
                    <ImageIcon size={13} /> Médiathèque
                  </button>
                  {/* Photo réelle (prise en vrai) : la boutique affiche « voir la photo réelle ». */}
                  <button type="button" aria-pressed={reelle}
                    onClick={() => setImages(im => im.map((x, j) => (j === i ? { ...x, alt: avecMarque(x.alt, !reelle) } : x)))}
                    className={`py-2 border rounded-lg text-xs font-semibold flex items-center justify-center gap-1 ${
                      reelle ? 'border-amber-500 bg-amber-500 text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
                    📸 {reelle ? 'Réelle ✓' : 'Réelle ?'}
                  </button>
                </div>
              </div>
              );
            })}
          </div>
          <button type="button" onClick={ajouterImage} className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
            <Plus size={13} /> Ajouter une photo
          </button>
          {televerse && <p className="mt-2 text-xs text-gray-400">Envoi de la photo…</p>}
        </div>
      </div>

      {bibliotheque !== null && (
        <MediaPicker onFermer={() => setBibliotheque(null)}
          onChoisir={(u) => { majImage(bibliotheque, u); setBibliotheque(null); }} />
      )}

      {erreur && <p className="mt-4 text-sm text-red-600 bg-red-50 p-3">{erreur}</p>}

      <div className="mt-5 flex gap-3">
        <button disabled={enregistrement} className="bg-ink text-white px-6 py-3 text-xs tracking-widest uppercase disabled:opacity-60">
          {enregistrement ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        <button type="button" onClick={() => navigate('/store/produits')} className="px-6 py-3 text-xs tracking-widest uppercase text-gray-500">
          Annuler
        </button>
      </div>
    </form>
  );
}
