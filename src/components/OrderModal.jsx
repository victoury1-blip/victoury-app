import React, { useState, useMemo, useRef, useEffect } from 'react';
import { MOTIFS, STATUTS_AVEC_MOTIF } from '../lib/motifsRetour';
import ConseilTaille, { optionPour } from './orders/ConseilTaille';
import { noteAvecWhatsApp } from '../lib/telephoneWhatsApp';
import PaysWhatsApp from './orders/PaysWhatsApp';
import { X, Check, Plus, Trash2 } from 'lucide-react';
import { useStatuses } from '../contexts/StatusContext';
import { loadProducts, SIZE_OPTIONS, NUMERIC_SIZES } from '../data/products';
import { orderableProducts } from '../lib/orderProducts';
import { useToast } from './Toast';
import ProductSelect from './orders/ProductSelect';

function getCitiesForLivreur(livreurName) {
  try {
    const livreurs = JSON.parse(localStorage.getItem('livreurs') || '[]');
    const liv = livreurs.find(l => l.nom === livreurName);
    if (!liv) return [];
    const frais = JSON.parse(localStorage.getItem(`frais_${liv.id}`) || '[]');
    return frais.map(f => f.ville).filter(Boolean).sort();
  } catch { return []; }
}

function getLivreurs() {
  try {
    const stored = JSON.parse(localStorage.getItem('livreurs') || '[]');
    if (Array.isArray(stored) && stored.length > 0) {
      return [{ value: '', label: 'Sélectionner un livreur' },
        ...stored.filter(l => l.statut !== false).map(l => ({ value: l.nom, label: l.nom }))];
    }
  } catch {}
  return [
    { value: '', label: 'Sélectionner un livreur' },
    { value: 'Ozon Express', label: 'Ozon Express' },
    { value: 'Mohamed et Younesse', label: 'Mohamed et Younesse' },
    { value: 'Local', label: 'Local' },
    { value: 'blackmandelivery', label: 'blackmandelivery' },
  ];
}

function SectionTitle({ icon, label }) {
  return (
    <div className="flex items-center gap-2 mb-4 pb-2 border-b border-gray-100">
      <span>{icon}</span>
      <span className="text-sm font-bold text-gray-900 uppercase tracking-wide">{label}</span>
    </div>
  );
}

function Field({ label, icon, children }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-500 mb-1.5">
        {icon && <span className="mr-1">{icon}</span>}{label}
      </label>
      {children}
    </div>
  );
}

const inputCls =
  'w-full border border-gray-200 rounded-lg px-3 py-2.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-300 bg-white transition';

function CityAutocomplete({ value, onChange, livreur }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const ref = useRef(null);
  const cities = useMemo(() => getCitiesForLivreur(livreur), [livreur]);

  useEffect(() => {
    function handleClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const filtered = cities.filter(c => {
    const q = (filter || value || '').toLowerCase();
    return !q || c.toLowerCase().includes(q);
  });

  return (
    <div className="relative" ref={ref}>
      <input
        value={value || ''}
        onChange={(e) => { onChange(e.target.value); setFilter(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        className={inputCls}
        placeholder="Ville"
      />
      {open && cities.length > 0 && (
        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
          {filtered.length === 0 && <div className="px-3 py-2 text-xs text-gray-400">Aucune ville trouvée</div>}
          {filtered.slice(0, 50).map(c => (
            <button
              key={c}
              type="button"
              onClick={() => { onChange(c); setOpen(false); setFilter(''); }}
              className={`w-full text-left px-3 py-2 text-sm hover:bg-blue-50 transition-colors ${c.toLowerCase() === (value || '').toLowerCase() ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700'}`}
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OrderModal({ order, onClose, onSave }) {
  const { statuses } = useStatuses();
  const toast = useToast();
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    ...order,
    recipient: { ...order.recipient },
    products: order.products || [
      { name: order.product.name, size: order.product.size, qty: order.product.qty },
    ],
    noteInterne: order.note || '',
    noteLivraison: order.noteLivraison || '',
    echange: order.echange || false,
  });

  function update(field, value) {
    setForm((p) => ({ ...p, [field]: value }));
  }
  function updateRecipient(field, value) {
    setForm((p) => ({ ...p, recipient: { ...p.recipient, [field]: value } }));
  }
  function updateProduct(idx, field, value) {
    setForm((p) => {
      const products = [...p.products];
      products[idx] = { ...products[idx], [field]: value };
      return { ...p, products };
    });
  }
  function addProduct() {
    setForm((p) => ({ ...p, products: [...p.products, { name: '', size: '', qty: 1 }] }));
  }
  function removeProduct(idx) {
    setForm((p) => ({ ...p, products: p.products.filter((_, i) => i !== idx) }));
  }

  function validate() {
    const errs = {};
    if (!form.recipient.name || !form.recipient.name.trim()) errs.name = 'Le nom est requis';
    const phoneDigits = (form.recipient.phone || '').replace(/\D/g, '');
    if (!form.recipient.phone || phoneDigits.length < 8) errs.phone = 'Numéro invalide (min 8 chiffres)';
    // Le prix 0 est autorisé (échange, cadeau…) ; on refuse seulement un nombre négatif ou invalide.
    if (form.price == null || form.price === '' || isNaN(Number(form.price)) || Number(form.price) < 0) errs.price = 'Le prix doit être un nombre valide (0 autorisé)';
    return errs;
  }

  async function handleSave() {
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSaving(true);
    try {
      const updated = {
        ...form,
        product: form.products[0] || form.product,
        note: form.noteInterne,
        // Numéro WhatsApp saisi → aussi dans la note livraison (pour le livreur).
        noteLivraison: noteAvecWhatsApp(form.noteLivraison, form.recipient.whatsapp),
      };
      onSave(updated);
      toast.success('Commande enregistrée');
    } catch (err) {
      console.error('Save failed:', err);
      toast.error('Erreur: ' + err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] sm:max-h-[92vh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0 bg-gray-900 rounded-t-2xl">
          <div>
            <h2 className="text-base font-bold text-white">
              Modifier la commande #{order.id}
            </h2>
            <p className="text-xs text-gray-300 mt-0.5">Mettez à jour les informations</p>
          </div>
          <button onClick={onClose} aria-label="Fermer" className="p-2 rounded-full hover:bg-gray-700 text-gray-300 transition">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">

          {/* INFORMATIONS PRINCIPALES */}
          <div>
            <SectionTitle icon="📋" label="Informations principales" />
            <div className="grid grid-cols-2 gap-4">
              <Field label="Statut">
                <select
                  value={form.status}
                  onChange={(e) => update('status', e.target.value)}
                  className={inputCls}
                >
                  {[{ value: '', label: 'Choisir un statut' }, ...statuses.filter(s => s.showInCommandes !== false)].map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </Field>

              {(STATUTS_AVEC_MOTIF.has(form.status) || form.recipient.motif) && (
                <Field label="Motif (retour / échange)">
                  <select value={form.recipient.motif || ''} onChange={(e) => updateRecipient('motif', e.target.value || undefined)}
                    className={`${inputCls} ${form.recipient.motif ? '' : 'border-amber-300'}`}>
                    <option value="">— Choisir le motif —</option>
                    {MOTIFS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </Field>
              )}

              <Field label="Nom du client">
                <input
                  value={form.recipient.name}
                  onChange={(e) => { updateRecipient('name', e.target.value); setErrors(p => ({ ...p, name: undefined })); }}
                  className={`${inputCls} ${errors.name ? 'border-red-400' : ''}`}
                  placeholder="Nom complet"
                />
                {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
              </Field>

              <Field label="Code d'envoi (VICT)" icon="🏷">
                <input
                  value={form.trackingNumber || ''}
                  onChange={(e) => update('trackingNumber', e.target.value.trim())}
                  className={`${inputCls} font-mono`}
                  placeholder="ex : VICT0012"
                />
              </Field>

              {form.status === 'reporter' && (
                <Field label="Date de report">
                  <input
                    type="date"
                    value={form.reportDate || ''}
                    onChange={(e) => update('reportDate', e.target.value)}
                    className={inputCls}
                  />
                </Field>
              )}

              <Field label="Téléphone" icon="📞">
                <input
                  value={form.recipient.phone}
                  onChange={(e) => { updateRecipient('phone', e.target.value); setErrors(p => ({ ...p, phone: undefined })); }}
                  className={`${inputCls} ${errors.phone ? 'border-red-400' : ''}`}
                  placeholder="+212..."
                />
                {errors.phone && <p className="text-xs text-red-500 mt-1">{errors.phone}</p>}
                <input
                  value={form.recipient.whatsapp || ''}
                  onChange={(e) => updateRecipient('whatsapp', e.target.value)}
                  inputMode="tel"
                  className={`${inputCls} mt-1.5 text-sm !border-green-400 placeholder:text-gray-400`}
                  placeholder="WhatsApp (si autre numéro)"
                />
                <PaysWhatsApp numero={form.recipient.whatsapp} />
              </Field>

              <Field label="Adresse" icon="📍">
                <input
                  value={form.recipient.address}
                  onChange={(e) => updateRecipient('address', e.target.value)}
                  className={inputCls}
                  placeholder="Adresse"
                />
              </Field>

              <Field label="Livreur" icon="🚚">
                <select
                  value={form.recipient.delivery || ''}
                  onChange={(e) => updateRecipient('delivery', e.target.value)}
                  className={inputCls}
                >
                  {getLivreurs().map((l) => (
                    <option key={l.value} value={l.value}>{l.label}</option>
                  ))}
                </select>
              </Field>

              <Field label="Ville" icon="🏙">
                <CityAutocomplete
                  value={form.recipient.city}
                  onChange={(v) => updateRecipient('city', v)}
                  livreur={form.recipient.delivery}
                />
              </Field>
            </div>
          </div>

          {/* PRODUITS */}
          <div>
            <SectionTitle icon="🛍" label="Produits" />
            <div className="mb-2">
              <ConseilTaille inputCls={inputCls} mesures={form.recipient.mesures}
                onMesures={(m) => updateRecipient('mesures', m)}
                onAppliquer={(t) => setForm(p => ({ ...p, products: p.products.map(x => ({ ...x, size: optionPour(t, SIZE_OPTIONS) })) }))} />
            </div>
            <div className="space-y-2">
              {form.products.map((prod, idx) => {
                // Seulement les siens : les articles d'affiliation sont remplis
                // par leur plateforme, jamais choisis à la main ici.
                const stockProducts = orderableProducts(loadProducts());
                const selProd = stockProducts.find(p => p.name === prod.name);
                // Par défaut : tailles vêtements (S…5XL). On ne montre les tailles
                // numériques (36-47) que si la taille déjà saisie est un nombre.
                // `variations` peut manquer sur un produit mal formé : sans ce
                // garde-fou, la fenêtre de commande plante et devient inutilisable.
                const sizes = selProd?.variations?.length
                  ? selProd.variations.map(v => v.taille)
                  : (prod.size && !isNaN(prod.size) ? NUMERIC_SIZES : SIZE_OPTIONS);
                const sizeOptions = sizes.includes(prod.size || '') || !prod.size ? sizes : [prod.size, ...sizes];
                return (
                  <div key={idx} className="flex flex-wrap items-center gap-2 bg-gray-50 rounded-lg p-2 border border-gray-100">
                    <ProductSelect value={prod.name}
                      onChange={(v) => { updateProduct(idx, 'name', v); updateProduct(idx, 'size', ''); }}
                      products={stockProducts} />
                    <select
                      value={prod.size || ''}
                      onChange={(e) => updateProduct(idx, 'size', e.target.value)}
                      className="border border-gray-200 rounded-lg px-2 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-200 bg-white w-20 shrink-0"
                    >
                      <option value="">Taille</option>
                      {sizeOptions.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <input
                      type="number" min={1} value={prod.qty}
                      onChange={(e) => updateProduct(idx, 'qty', Number(e.target.value))}
                      className="border border-gray-200 rounded-lg px-2 py-2 text-sm text-center text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-200 bg-white w-12 shrink-0"
                    />
                    {/* Retour partiel : la cliente rend CET article et garde les autres. */}
                    {form.products.length > 1 && (
                      <button type="button" onClick={() => updateProduct(idx, 'retour', !prod.retour)}
                        title={prod.retour ? 'Article rendu (retour partiel) — cliquer pour annuler' : 'Marquer cet article comme rendu (retour partiel)'}
                        className={`px-2 py-2 rounded-lg text-xs font-bold shrink-0 border transition ${prod.retour ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-orange-600 border-orange-300 hover:bg-orange-50'}`}>
                        ↩ Retour
                      </button>
                    )}
                    <button onClick={() => removeProduct(idx)} aria-label="Supprimer"
                      className="ml-auto p-2 rounded-lg bg-red-500 text-white hover:bg-red-600 shrink-0 transition">
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
              <button
                onClick={addProduct}
                className="w-full border-2 border-dashed border-gray-200 rounded-lg py-2.5 text-sm text-gray-400 hover:border-blue-300 hover:text-blue-500 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus size={14} /> Ajouter un produit
              </button>
            </div>
          </div>

          {/* PAIEMENT & OPTIONS */}
          <div>
            <SectionTitle icon="💰" label="Paiement & Options" />
            <div className="grid grid-cols-2 gap-4 items-end">
              <Field label="Prix total" icon="💵">
                <input
                  type="number"
                  inputMode="decimal"
                  autoComplete="off"
                  value={form.price}
                  onChange={(e) => { update('price', Number(e.target.value)); setErrors(p => ({ ...p, price: undefined })); }}
                  className={`${inputCls} ${errors.price ? 'border-red-400' : ''}`}
                  placeholder="0.00"
                />
                {errors.price && <p className="text-xs text-red-500 mt-1">{errors.price}</p>}
              </Field>
              <Field label="Échange" icon="🔄">
                <button
                  onClick={() => update('echange', !form.echange)}
                  className={`w-full py-2.5 rounded-lg text-sm font-bold transition-colors ${
                    form.echange
                      ? 'bg-green-500 text-white hover:bg-green-600'
                      : 'bg-red-500 text-white hover:bg-red-600'
                  }`}
                >
                  {form.echange ? 'OUI' : 'NON'}
                </button>
              </Field>
            </div>
          </div>

          {/* NOTES */}
          <div>
            <SectionTitle icon="📝" label="Notes" />
            <div className="space-y-4">
              <Field label="Note interne" icon="🔒">
                <textarea
                  value={form.noteInterne}
                  onChange={(e) => update('noteInterne', e.target.value)}
                  rows={3}
                  className={`${inputCls} resize-none`}
                  placeholder="Note interne..."
                />
              </Field>
              <Field label="Note Livraison" icon="🚛">
                <textarea
                  value={form.noteLivraison}
                  onChange={(e) => update('noteLivraison', e.target.value)}
                  rows={3}
                  className={`${inputCls} resize-none`}
                  placeholder="Note pour le livreur..."
                />
              </Field>
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3 bg-gray-50/80 rounded-b-2xl shrink-0 pb-[env(safe-area-inset-bottom,16px)]">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-100 transition-colors"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Check size={14} />
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}
