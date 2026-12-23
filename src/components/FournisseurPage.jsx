import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Plus, X, Pencil, Trash2, Truck, Package, Search, Lock, FileText, Eye, EyeOff, Undo2, Camera, Upload, Loader2 } from 'lucide-react';
import { cloudGet, cloudSet } from '../lib/cloudSettings';
import { useToast } from './Toast';
import useSearchShortcut from '../hooks/useSearchShortcut';
import BonFournisseurModal from './fournisseur/BonFournisseurModal';
import CameraPhoto from './fournisseur/CameraPhoto';
import AjoutRecu from './fournisseur/AjoutRecu';
import RecusVersement from './fournisseur/RecusVersement';
import HistoriqueVersements from './fournisseur/HistoriqueVersements';
import { envoyerPhotoBon, supprimerPhotoBon, versIso, versFr } from '../lib/photosFournisseur';

const STORAGE_KEY = 'victoury_fournisseur_factures';
const LEGACY_KEY = 'victoury_fournisseur'; // ancienne liste plate d'articles


/* Statuts « sortis » : la pièce a quitté le stock (expédiée / livrée / échangée). */

const norm = (s) => (s || '').toString().toLowerCase().trim();

/* Quantité totale d'un article = somme des quantités par taille. */
const itemQty = (it) => (it.sizes || []).reduce((n, s) => n + (parseInt(s.qte, 10) || 0), 0);
const itemCost = (it) => (parseFloat(it.prix) || 0) * itemQty(it);


const fieldCls = 'border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-300';
const inputCls = `w-full ${fieldCls}`;

/* ── Modal d'ajout / édition d'un article (avec tailles) ── */
/* ── Règlements fournisseur ─────────────────────────────────────────────────
   Une facture fournisseur se paie rarement en une fois : on enregistre chaque
   versement (montant, date, moyen) pour savoir à tout moment ce qui reste dû. */
const PAY_METHODS = [
  { value: 'especes',  label: 'Espèces',  color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'virement', label: 'Virement', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'cheque',   label: 'Chèque',   color: 'bg-amber-50 text-amber-700 border-amber-200' },
];
const methodOf = (v) => PAY_METHODS.find(m => m.value === v) || PAY_METHODS[0];

const paidOf = (f) => (f?.paiements || []).reduce((n, p) => n + (parseFloat(p.montant) || 0), 0);

/* Retours au fournisseur (pièces défectueuses renvoyées) : ni payées, ni
   gardées — elles sortent du coût de la facture et donc du reste à payer. */
const retourQty = (r) => parseInt(r.qte, 10) || 0;
const retourMontant = (r) => retourQty(r) * (parseFloat(r.prix) || 0);
const retoursQtyOf = (f) => (f?.retours || []).reduce((n, r) => n + retourQty(r), 0);
const retoursMontantOf = (f) => (f?.retours || []).reduce((n, r) => n + retourMontant(r), 0);
const factureCout = (f) => (f?.items || []).reduce((n, it) => n + itemCost(it), 0);
/** Coût de la facture une fois les retours déduits. */
const factureNet = (f) => factureCout(f) - retoursMontantOf(f);

/** Date du jour au format jj/mm/aaaa, pour préremplir le formulaire. */
function todayFr() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function PaiementModal({ facture, reste, onClose, onSave, onAjouterRecu, onSupprimerRecu }) {
  const toast = useToast();
  // Reçu du virement / chèque : envoyé dès qu'il est choisi, et retiré du
  // stockage si on annule le versement.
  const [recus, setRecus] = useState([]);
  const [envoi, setEnvoi] = useState(0);
  const [camera, setCamera] = useState(false);
  const refPhoto = useRef(null);
  const refImport = useRef(null);
  async function ajouterRecus(fichiers) {
    const liste = [...(fichiers || [])].filter(f => f.type?.startsWith('image/') || f.type === 'application/pdf');
    for (const f of liste) {
      setEnvoi(n => n + 1);
      try {
        const r = await envoyerPhotoBon(`${facture.id}/versements`, f);
        setRecus(x => [...x, { ...r, apercu: r.type === 'image' ? URL.createObjectURL(f) : null }]);
      } catch (e) {
        toast.error(/bucket/i.test(e.message || '')
          ? 'Espace photos pas encore créé : passez le SQL « fournisseur_photos » dans Supabase.'
          : `Envoi impossible : ${e.message}`);
      } finally { setEnvoi(n => n - 1); }
    }
  }
  function retirerRecu(path) {
    supprimerPhotoBon(path).catch(() => {});
    setRecus(x => x.filter(r => r.path !== path));
  }
  function annuler() {
    recus.forEach(r => supprimerPhotoBon(r.path).catch(() => {}));
    onClose();
  }
  /* Montant VIDE au départ. Pré-rempli avec le reste dû, le champ donnait à
     croire qu'un versement était déjà là — et valider sans y toucher soldait
     la facture d'un coup, alors qu'on venait souvent n'ajouter qu'un acompte.
     Le bouton « Solder le reste » remplit le champ quand c'est bien l'intention. */
  const [form, setForm] = useState({
    montant: '',
    date: todayFr(),
    methode: 'especes',
    note: '',
  });
  const dejaVerses = facture?.paiements || [];
  const montant = parseFloat(form.montant) || 0;
  const invalide = montant <= 0;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[88vh] overflow-y-auto animate-fade-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <h2 className="font-bold text-gray-900">Ajouter un versement</h2>
            <p className="text-xs text-gray-400 mt-0.5">{facture.ref} · reste {reste.toLocaleString('fr-FR')} DH</p>
          </div>
          <button onClick={annuler} aria-label="Fermer" className="p-1.5 rounded hover:bg-gray-100"><X size={15} className="text-gray-400" /></button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Montant (DH)</label>
            <input type="number" min="0" step="0.01" value={form.montant} autoFocus
              onChange={(e) => setForm(p => ({ ...p, montant: e.target.value }))}
              className={fieldCls + ' w-full font-bold'} placeholder="0" />
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-[11px] text-gray-500">Reste dû : <b>{reste.toLocaleString('fr-FR')} DH</b></span>
              {reste > 0 && (
                <button type="button" onClick={() => setForm(p => ({ ...p, montant: String(reste) }))}
                  className="text-[11px] font-semibold text-blue-600 hover:underline">Solder le reste</button>
              )}
            </div>
            {montant > reste && reste >= 0 && (
              <p className="text-[11px] text-amber-600 mt-1">Ce versement dépasse le reste dû ({reste.toLocaleString('fr-FR')} DH).</p>
            )}
          </div>

          {/* Versements déjà enregistrés : sans eux, on ne sait pas, au moment
              d'en ajouter un, ce qui a déjà été réglé ni quand. */}
          {dejaVerses.length > 0 && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1.5">Déjà versé ({dejaVerses.length})</p>
              <div className="space-y-1">
                {dejaVerses.map(p => (
                  <div key={p.id} className="flex items-center gap-2 text-xs bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5">
                    <span className="font-bold text-gray-700">{(parseFloat(p.montant) || 0).toLocaleString('fr-FR')} DH</span>
                    <span className="text-gray-400">{methodOf(p.methode).label}</span>
                    {p.note && <span className="text-gray-500 truncate min-w-0" title={p.note} dir="auto">💬 {p.note}</span>}
                    <span className="text-gray-400 ml-auto whitespace-nowrap">{p.date}</span>
                    <RecusVersement recus={p.recus || []} onSupprimer={onSupprimerRecu && (path => onSupprimerRecu(p.id, path))} />
                    {onAjouterRecu && <AjoutRecu factureId={facture.id} onAjoute={rs => onAjouterRecu(p.id, rs)} />}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Date</label>
            <input value={form.date} onChange={(e) => setForm(p => ({ ...p, date: e.target.value }))}
              className={fieldCls + ' w-full'} placeholder="jj/mm/aaaa" />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Moyen de paiement</label>
            <div className="flex gap-2">
              {PAY_METHODS.map(m => (
                <button key={m.value} type="button" onClick={() => setForm(p => ({ ...p, methode: m.value }))}
                  className={`flex-1 px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                    form.methode === m.value ? m.color : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
                  }`}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Note (facultatif)</label>
            <input value={form.note} onChange={(e) => setForm(p => ({ ...p, note: e.target.value }))}
              className={fieldCls + ' w-full'} placeholder="N° de chèque, référence…" />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Reçu du versement (facultatif)</label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setCamera(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gray-900 text-white text-xs font-semibold">
                <Camera size={14} /> Prendre une photo
              </button>
              <button type="button" onClick={() => refImport.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 text-gray-700 text-xs font-semibold hover:bg-gray-50">
                <Upload size={14} /> Importer
              </button>
              {envoi > 0 && <span className="flex items-center gap-1 text-xs text-gray-500"><Loader2 size={13} className="animate-spin" /> Envoi…</span>}
            </div>
            {camera && (
              <CameraPhoto onFermer={() => setCamera(false)}
                onPhoto={f => { setCamera(false); ajouterRecus([f]); }}
                onIndisponible={() => { setCamera(false); refPhoto.current?.click(); }} />
            )}
            <input ref={refPhoto} type="file" accept="image/*" capture="environment" className="hidden"
              onChange={e => { ajouterRecus(e.target.files); e.target.value = ''; }} />
            <input ref={refImport} type="file" accept="image/*,application/pdf" multiple className="hidden"
              onChange={e => { ajouterRecus(e.target.files); e.target.value = ''; }} />
            {recus.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {recus.map(r => (
                  <div key={r.path} className="relative w-16 h-20 rounded-lg overflow-hidden border border-gray-200 bg-gray-50 flex items-center justify-center">
                    {r.apercu ? <img src={r.apercu} alt={r.nom} className="w-full h-full object-cover" /> : <FileText size={22} className="text-gray-400" />}
                    <button type="button" onClick={() => retirerRecu(r.path)} title="Retirer"
                      className="absolute top-0.5 right-0.5 p-0.5 rounded bg-white/90 text-red-500 shadow"><X size={11} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex gap-2 px-5 py-4 border-t border-gray-100">
          <button onClick={annuler} className="flex-1 py-2.5 rounded-lg border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50">Annuler</button>
          <button onClick={() => onSave({
              id: `PAY${Date.now()}${Math.floor(Math.random() * 1000)}`,
              montant, date: form.date.trim() || todayFr(), methode: form.methode, note: form.note.trim(),
              ...(recus.length ? { recus: recus.map(({ apercu, ...r }) => r) } : {}),
            })}
            disabled={invalide || envoi > 0}
            className="flex-1 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-40">
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

function RetourModal({ facture, onClose, onSave }) {
  const items = facture?.items || [];
  // Bon de retour seul (sans articles achetés) : on choisit le modèle rendu.
  const libre = items.length === 0;
  const [form, setForm] = useState(() => ({
    itemId: items.length === 1 ? items[0].id : '',
    qte: '',
    prix: items.length === 1 ? String(items[0].prix || '') : '',
    date: todayFr(),
    note: '',
    modele: '', couleur: '', autre: false,
  }));
  const choisirArticle = (id) => {
    const it = items.find(i => i.id === id);
    setForm(p => ({ ...p, itemId: id, prix: it ? String(it.prix || '') : p.prix }));
  };
  const qte = parseInt(form.qte, 10) || 0;
  const prix = parseFloat(form.prix) || 0;
  const total = qte * prix;
  const article = items.find(i => i.id === form.itemId);

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[88vh] overflow-y-auto animate-fade-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <h2 className="font-bold text-gray-900">Retour au fournisseur</h2>
            <p className="text-xs text-gray-400 mt-0.5">{facture ? facture.ref : 'Nouveau bon de retour'} · pièces renvoyées au fournisseur</p>
          </div>
          <button onClick={onClose} aria-label="Fermer" className="p-1.5 rounded hover:bg-gray-100"><X size={15} className="text-gray-400" /></button>
        </div>

        <div className="p-5 space-y-4">
          {libre && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Modèle rendu</label>
                <div className="grid grid-cols-2 gap-2">
                  {MODELES_FOURNISSEUR.map(m => (
                    <button key={m.modele} type="button"
                      onClick={() => setForm(p => ({ ...p, modele: m.modele, prix: String(m.prix), autre: false }))}
                      className={`text-left border rounded-xl px-3 py-2.5 transition ${form.modele === m.modele && !form.autre ? 'border-orange-400 bg-orange-50 ring-2 ring-orange-200' : 'border-gray-200 hover:bg-gray-50'}`}>
                      <p className="text-sm font-semibold text-gray-800">{m.modele}</p>
                      <p className="text-xs text-gray-500">{m.prix} DH la pièce</p>
                    </button>
                  ))}
                </div>
                {!form.autre ? (
                  <button type="button" onClick={() => setForm(p => ({ ...p, autre: true, modele: '' }))} className="mt-2 text-xs text-gray-500 hover:text-gray-700">+ Autre modèle</button>
                ) : (
                  <input value={form.modele} autoFocus onChange={(e) => setForm(p => ({ ...p, modele: e.target.value }))}
                    className={fieldCls + ' w-full mt-2'} placeholder="Nom du modèle" />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Couleur(s) <span className="text-gray-400">— facultatif</span></label>
                <input value={form.couleur} onChange={(e) => setForm(p => ({ ...p, couleur: e.target.value }))}
                  className={fieldCls + ' w-full'} placeholder="Ex: bleu, noir" />
              </div>
            </div>
          )}

          {items.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1.5">Article</label>
              <select value={form.itemId} onChange={(e) => choisirArticle(e.target.value)} className={fieldCls + ' w-full bg-white'}>
                <option value="">— Choisir —</option>
                {items.map(it => (
                  <option key={it.id} value={it.id}>{it.modele}{it.couleur ? ` (${it.couleur})` : ''} · {(it.prix || 0).toLocaleString('fr-FR')} DH</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1.5">Quantité rendue</label>
              <input type="number" inputMode="numeric" min="0" value={form.qte} autoFocus
                onChange={(e) => setForm(p => ({ ...p, qte: e.target.value }))}
                className={fieldCls + ' w-full font-bold'} placeholder="0" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1.5">Prix unitaire (DH)</label>
              <input type="number" inputMode="decimal" min="0" value={form.prix}
                onChange={(e) => setForm(p => ({ ...p, prix: e.target.value }))}
                className={fieldCls + ' w-full font-bold'} placeholder="0" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Date</label>
            <input value={form.date} onChange={(e) => setForm(p => ({ ...p, date: e.target.value }))}
              className={fieldCls + ' w-full'} placeholder="jj/mm/aaaa" />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Motif (facultatif)</label>
            <input value={form.note} onChange={(e) => setForm(p => ({ ...p, note: e.target.value }))}
              className={fieldCls + ' w-full'} placeholder="Défaut de couture, tache…" />
          </div>

          <div className="bg-orange-50 border border-orange-100 rounded-lg px-3 py-2 flex items-center justify-between">
            <span className="text-xs text-orange-700 font-semibold">Déduit du reste à payer</span>
            <span className="text-lg font-bold text-orange-700">−{total.toLocaleString('fr-FR')} DH</span>
          </div>
        </div>

        <div className="flex gap-2 px-5 py-4 border-t border-gray-100">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-lg border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50">Annuler</button>
          <button onClick={() => onSave({
              id: `RET${Date.now()}${Math.floor(Math.random() * 1000)}`,
              itemId: form.itemId || null,
              modele: article ? `${article.modele}${article.couleur ? ` (${article.couleur})` : ''}`
                : libre ? `${form.modele.trim()}${form.couleur.trim() ? ` (${form.couleur.trim()})` : ''}` : '',
              qte, prix, date: form.date.trim() || todayFr(), note: form.note.trim(),
            })}
            disabled={qte <= 0 || prix <= 0 || (libre && !form.modele.trim())}
            className="flex-1 py-2.5 rounded-lg bg-orange-500 text-white text-sm font-semibold hover:bg-orange-600 disabled:opacity-40">
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

/* Modèles achetés chez le fournisseur, avec leur prix d'achat habituel :
   un clic remplit le nom et le prix (modifiable). */
const MODELES_FOURNISSEUR = [
  { modele: 'Ensemble Sport', prix: 100 },
  { modele: 'Ensemble Hijab Sport', prix: 125 },
];

function ItemModal({ item, datePriseInitiale, onClose, onSave }) {
  // Date à laquelle la marchandise a été prise (la date du bon), pas le jour
  // où on la saisit dans l'appli.
  const [datePrise, setDatePrise] = useState(() => versIso(datePriseInitiale || todayFr()));
  /* Plus de détail par taille : seulement la quantité totale prise chez le
     fournisseur. Elle est enregistrée comme une seule ligne « Total » de
     `sizes`, que le reste de la page sait déjà additionner (itemQty). */
  const [form, setForm] = useState(() => item
    ? { modele: item.modele || '', couleur: item.couleur || '', prix: item.prix ?? '', qte: itemQty(item) || '' }
    : { modele: '', couleur: '', prix: '', qte: '' });
  const u = (k, v) => setForm(p => ({ ...p, [k]: v }));
  const choisi = MODELES_FOURNISSEUR.find(m => m.modele === form.modele);
  const [autre, setAutre] = useState(() => !!item && !MODELES_FOURNISSEUR.some(m => m.modele === item.modele));

  const qty = parseInt(form.qte, 10) || 0;
  const total = (parseFloat(form.prix) || 0) * qty;

  function save() {
    if (!form.modele.trim() || qty <= 0) return;
    onSave({
      id: item?.id || `F${Date.now()}${Math.floor(Math.random() * 1000)}`,
      modele: form.modele.trim(),
      couleur: form.couleur.trim(),
      prix: parseFloat(form.prix) || 0,
      sizes: [{ taille: 'Total', qte: qty }],
    }, item ? null : (versFr(datePrise) || todayFr()));
  }

  const puce = (actif) => `flex-1 rounded-xl border-2 px-3 py-3 text-left transition-colors ${actif ? 'border-blue-600 bg-blue-50' : 'border-gray-200 hover:border-blue-300'}`;

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[88vh] flex flex-col overflow-hidden animate-fade-in" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-gray-900 rounded-t-2xl shrink-0">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Truck size={16} /> {item ? 'Modifier' : 'Nouvel'} article fournisseur
          </h2>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-700 text-gray-300"><X size={18} /></button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1.5">Modèle</label>
            <div className="flex gap-2">
              {MODELES_FOURNISSEUR.map(m => (
                <button key={m.modele} type="button"
                  onClick={() => { setAutre(false); setForm(p => ({ ...p, modele: m.modele, prix: m.prix })); }}
                  className={puce(!autre && choisi?.modele === m.modele)}>
                  <span className="block text-sm font-bold text-gray-800">{m.modele}</span>
                  <span className="block text-xs text-gray-500">{m.prix} DH la pièce</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => { setAutre(true); setForm(p => ({ ...p, modele: choisi ? '' : p.modele })); }}
              className={`mt-2 text-xs font-semibold ${autre ? 'text-blue-700' : 'text-gray-500 hover:text-blue-600'}`}>
              + Autre modèle
            </button>
            {autre && (
              <input value={form.modele} onChange={e => u('modele', e.target.value)} className={`${inputCls} mt-2`} placeholder="Nom du modèle" autoFocus />
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 mb-1">
              Couleur(s) <span className="text-gray-400 font-normal">— facultatif</span>
            </label>
            <input value={form.couleur} onChange={e => u('couleur', e.target.value)} className={inputCls} placeholder="Ex: bleu, noir" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Quantité totale</label>
              <input type="number" inputMode="numeric" min="1" value={form.qte} onChange={e => u('qte', e.target.value)}
                className={`${inputCls} text-lg font-bold`} placeholder="0" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Prix unitaire (DH)</label>
              <input type="number" inputMode="decimal" value={form.prix} onChange={e => u('prix', e.target.value)} className={`${inputCls} text-lg`} placeholder="0" />
            </div>
          </div>

          {!item && (
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">📦 Date de prise (date du bon)</label>
              <input type="date" value={datePrise} max={new Date().toISOString().slice(0, 10)}
                onChange={e => setDatePrise(e.target.value)} className={inputCls} />
            </div>
          )}

          <div className="bg-gray-50 rounded-lg px-3 py-2 flex items-center justify-between">
            <span className="text-xs text-gray-500 font-semibold">{qty} pièce{qty > 1 ? 's' : ''} × {parseFloat(form.prix) || 0} DH</span>
            <span className="text-lg font-bold text-gray-800">{total.toLocaleString('fr-FR')} DH</span>
          </div>
        </div>

        <div className="flex gap-2 px-6 py-4 border-t border-gray-100 shrink-0">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-lg text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200">Annuler</button>
          <button onClick={save} disabled={!form.modele.trim() || qty <= 0}
            className="flex-1 py-2.5 rounded-lg text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40">Enregistrer</button>
        </div>
      </div>
    </div>
  );
}

export default function FournisseurPage() {
  const toast = useToast();

  /* Factures fournisseur : { id, ref, date, status: 'ouverte'|'cloturee', items: [] } */
  const [factures, setFactures] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
      // Migration depuis l'ancienne liste plate d'articles.
      const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]');
      if (Array.isArray(legacy) && legacy.length) {
        return [{
          id: `FA${Date.now()}`, ref: 'FRS-0001',
          date: new Date().toLocaleDateString('fr-FR'), status: 'ouverte',
          items: legacy.map(l => ({
            id: l.id, modele: l.modele, couleur: l.couleur, prix: l.prix,
            sizes: l.quantite ? [{ taille: '—', qte: l.quantite }] : [],
          })),
        }];
      }
    } catch {}
    return [];
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [modalItem, setModalItem] = useState(null);       // article en édition
  const [targetFactureId, setTargetFactureId] = useState(null);
  const [search, setSearch] = useState('');
  // Factures dépliées : le contenu n'apparaît qu'au clic sur l'œil (vue façon facture).
  const [expanded, setExpanded] = useState(() => new Set());
  const [payFacture, setPayFacture] = useState(null);
  const [retourFacture, setRetourFacture] = useState(null);
  const toggleExpand = (id) => setExpanded(prev => {
    const n = new Set(prev);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });
  const searchRef = useRef(null);
  useSearchShortcut(searchRef);

  useEffect(() => {
    cloudGet(STORAGE_KEY).then(remote => {
      if (Array.isArray(remote) && remote.length) setFactures(remote);
    }).catch(() => {});
  }, []);

  // Liste la plus récente : une photo qui finit d'envoyer après un autre
  // changement ne doit pas écraser ce changement.
  const facturesRef = useRef(factures);
  facturesRef.current = factures;

  function persist(next) {
    facturesRef.current = next;
    setFactures(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    cloudSet(STORAGE_KEY, next);
  }

  const openFacture = factures.find(f => f.status === 'ouverte') || null;

  function nextRef(list) {
    const max = list.reduce((m, f) => {
      const n = parseInt(String(f.ref || '').replace(/\D/g, ''), 10) || 0;
      return n > m ? n : m;
    }, 0);
    return `FRS-${String(max + 1).padStart(4, '0')}`;
  }

  /* Ajouter un article : va dans la facture ouverte ; s'il n'y en a pas
     (première fois ou dernière clôturée), une NOUVELLE facture est créée. */
  function openAddModal() {
    setModalItem(null);
    setTargetFactureId(openFacture?.id || null);
    setModalOpen(true);
  }

  function saveItem(item, datePrise) {
    let next;
    if (modalItem) {
      // édition d'un article existant
      next = factures.map(f => ({ ...f, items: (f.items || []).map(i => i.id === item.id ? item : i) }));
      toast.success('Article modifié');
    } else {
      const targetId = targetFactureId || openFacture?.id;
      if (targetId) {
        next = factures.map(f => f.id === targetId ? { ...f, items: [...(f.items || []), item], ...(datePrise ? { datePrise } : {}) } : f);
        toast.success('Article ajouté à la facture');
      } else {
        const facture = {
          id: `FA${Date.now()}`, ref: nextRef(factures),
          date: datePrise || todayFr(), ...(datePrise ? { datePrise } : {}), status: 'ouverte', items: [item],
        };
        next = [facture, ...factures];
        toast.success(`Nouvelle facture ${facture.ref} créée`);
      }
    }
    persist(next);
    setModalOpen(false);
    setModalItem(null);
    setTargetFactureId(null);
  }

  function cloturerFacture(id) {
    if (!confirm('Clôturer cette facture ? Le prochain article créera une nouvelle facture.')) return;
    persist(factures.map(f => f.id === id ? { ...f, status: 'cloturee' } : f));
    toast.success('Facture clôturée');
  }

  function rouvrirFacture(id) {
    // Une seule facture ouverte à la fois.
    persist(factures.map(f => f.id === id ? { ...f, status: 'ouverte' } : { ...f, status: 'cloturee' }));
  }

  function deleteFacture(id) {
    if (!confirm('Supprimer cette facture et tous ses articles ?')) return;
    persist(factures.filter(f => f.id !== id));
  }

  /* ── Versements ── */
  function addPaiement(factureId, paiement) {
    persist(factures.map(f => f.id === factureId
      ? { ...f, paiements: [...(f.paiements || []), paiement] }
      : f));
    setPayFacture(null);
  }

  function deletePaiement(factureId, paiementId) {
    if (!confirm('Supprimer ce versement ?')) return;
    const p = factures.find(f => f.id === factureId)?.paiements?.find(x => x.id === paiementId);
    (p?.recus || []).forEach(r => supprimerPhotoBon(r.path).catch(() => {}));
    persist(factures.map(f => f.id === factureId
      ? { ...f, paiements: (f.paiements || []).filter(p => p.id !== paiementId) }
      : f));
  }

  /* ── Bon papier du fournisseur : date de prise + photos ── */
  const [bonFactureId, setBonFactureId] = useState(null);
  const bonFacture = factures.find(f => f.id === bonFactureId) || null;
  function modifierFacture(factureId, changer) {
    persist(facturesRef.current.map(f => f.id === factureId ? changer(f) : f));
  }

  /* Reçu ajouté après coup à un versement déjà enregistré. */
  function ajouterRecusVersement(factureId, paiementId, recus) {
    modifierFacture(factureId, f => ({
      ...f,
      paiements: (f.paiements || []).map(p => p.id === paiementId ? { ...p, recus: [...(p.recus || []), ...recus] } : p),
    }));
  }

  /* Reçu envoyé par erreur : retiré du versement et du stockage. */
  function supprimerRecuVersement(factureId, paiementId, path) {
    supprimerPhotoBon(path).catch(() => { /* déjà absent : on le retire quand même */ });
    modifierFacture(factureId, f => ({
      ...f,
      paiements: (f.paiements || []).map(p => p.id === paiementId ? { ...p, recus: (p.recus || []).filter(r => r.path !== path) } : p),
    }));
  }

  /* Bon de retour seul : un bon qui ne contient QUE des pièces rendues. Son
     total est négatif et vient en déduction du reste à payer global. */
  const [bonRetourOuvert, setBonRetourOuvert] = useState(false);
  function creerBonRetour(retour) {
    const bon = {
      id: `FA${Date.now()}`, ref: nextRef(factures), type: 'retour',
      date: retour.date || todayFr(), status: 'cloturee', items: [], retours: [retour],
    };
    persist([bon, ...factures]);
    setBonRetourOuvert(false);
    toast.success(`Bon de retour ${bon.ref} : −${retourMontant(retour).toLocaleString('fr-FR')} DH`);
  }

  /* ── Retours ── */
  function addRetour(factureId, retour) {
    persist(factures.map(f => f.id === factureId
      ? { ...f, retours: [...(f.retours || []), retour] }
      : f));
    setRetourFacture(null);
    toast.success(`Retour enregistré : −${retourMontant(retour).toLocaleString('fr-FR')} DH`);
  }

  function deleteRetour(factureId, retourId) {
    if (!confirm('Supprimer ce retour ?')) return;
    persist(factures.map(f => f.id === factureId
      ? { ...f, retours: (f.retours || []).filter(r => r.id !== retourId) }
      : f));
  }

  function deleteItem(factureId, itemId) {
    if (!confirm('Supprimer cet article ?')) return;
    persist(factures.map(f => f.id === factureId ? { ...f, items: (f.items || []).filter(i => i.id !== itemId) } : f));
  }

  const totals = useMemo(() => {
    let cout = 0, qte = 0, retQte = 0, retMontant = 0;
    for (const f of factures) {
      for (const it of (f.items || [])) {
        cout += itemCost(it);
        qte += itemQty(it);
      }
      retQte += retoursQtyOf(f);
      retMontant += retoursMontantOf(f);
    }
    // Les pièces rendues ne sont ni dues ni gardées.
    cout -= retMontant;
    qte -= retQte;
    const paye = factures.reduce((n, f) => n + paidOf(f), 0);
    const du = cout - paye;
    /* Prix moyen réellement payé la pièce, déduit des factures — et non un
       montant fixé en dur : le jour où le fournisseur change son tarif, le
       compte suit tout seul. */
    const prixPiece = qte > 0 ? cout / qte : 0;
    /* Pièces que la somme encore due représente, facture par facture, au
       prix de CETTE facture : avec un prix moyen global, les factures
       Ensemble Sport (100 DH) et Hijab (125 DH) se mélangeaient et le compte
       était faux d'une dizaine de pièces. */
    let piecesDues = 0;
    for (const f of factures) {
      const q = (f.items || []).reduce((n, it) => n + itemQty(it), 0) - retoursQtyOf(f);
      const net = factureNet(f);
      const reste = net - paidOf(f);
      if (q > 0 && net > 0 && reste > 0) piecesDues += reste / (net / q);
    }
    piecesDues = Math.round(piecesDues);
    return { cout, qte, paye, du, prixPiece, piecesDues, retQte, retMontant };
  }, [factures]);

  const visibleFactures = useMemo(() => {
    const q = norm(search);
    if (!q) return factures;
    return factures
      .map(f => ({ ...f, items: (f.items || []).filter(i => norm(i.modele).includes(q) || norm(i.couleur).includes(q)) }))
      .filter(f => f.items.length || norm(f.ref).includes(q));
  }, [factures, search]);

  return (
    <div className="p-4 sm:p-6 page-enter">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="p-2 rounded-xl bg-amber-100 shrink-0"><Truck size={18} className="text-amber-600" /></span>
          <h1 className="text-xl font-bold text-gray-800 truncate">Fournisseur</h1>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button onClick={() => setBonRetourOuvert(true)} title="Bon de retour"
            className="flex items-center gap-1 sm:gap-2 bg-orange-500 hover:bg-orange-600 text-white px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap">
            <Undo2 size={14} /> <span className="sm:hidden">Retour</span><span className="hidden sm:inline">Bon de retour</span>
          </button>
          <button onClick={openAddModal}
            className="flex items-center gap-1 sm:gap-2 bg-blue-600 hover:bg-blue-700 text-white px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition whitespace-nowrap">
            <Plus size={14} /> Ajouter
          </button>
        </div>
      </div>

      {/* Résumé global */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 mb-5">
        <SummaryCard label="Coût total" value={`${totals.cout.toLocaleString('fr-FR')} DH`} color="text-gray-800" />
        <SummaryCard label="Qté prise" value={totals.qte} color="text-blue-600" />
        <SummaryCard label="Payé" value={`${totals.paye.toLocaleString('fr-FR')} DH`} color="text-emerald-600" />
        <SummaryCard label="Reste à payer" value={`${totals.du.toLocaleString('fr-FR')} DH`}
          color={totals.du > 0 ? 'text-red-600' : 'text-emerald-700'} />
        <SummaryCard label="Pièces non payées" value={totals.piecesDues}
          color={totals.piecesDues > 0 ? 'text-amber-600' : 'text-emerald-700'}
          hint={totals.prixPiece > 0 ? `au prix de chaque facture · moyenne ${Math.round(totals.prixPiece).toLocaleString('fr-FR')} DH` : undefined} />
        <SummaryCard label="Retours" value={`${totals.retQte} pcs`} color={totals.retQte > 0 ? 'text-orange-600' : 'text-gray-400'}
          hint={totals.retMontant > 0 ? `−${totals.retMontant.toLocaleString('fr-FR')} DH déduits` : 'Pièces défectueuses rendues'} />
      </div>

      <HistoriqueVersements factures={factures} methods={PAY_METHODS} methodOf={methodOf}
        onAjouterRecu={ajouterRecusVersement} onSupprimerRecu={supprimerRecuVersement} />

      <div className="relative mb-4 max-w-xs">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input ref={searchRef} value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Rechercher... (/)" className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
      </div>

      {visibleFactures.length === 0 && (
        <div className="border border-gray-200 rounded-xl bg-white p-10 text-center shadow-sm">
          <Package size={44} className="mx-auto text-gray-300 mb-3" />
          <p className="text-gray-400 mb-1">Aucune facture fournisseur</p>
          <p className="text-xs text-gray-400">Cliquez « Ajouter » : une facture sera créée automatiquement.</p>
        </div>
      )}

      <div className="space-y-5">
        {visibleFactures.map(f => {
          const fQte = (f.items || []).reduce((n, it) => n + itemQty(it), 0) - retoursQtyOf(f);
          const fRet = retoursMontantOf(f);
          const fCout = factureNet(f);
          const ouverte = f.status === 'ouverte';
          const estRetour = f.type === 'retour';
          const fPaye = paidOf(f);
          const fDu = fCout - fPaye;
          const solde = fDu <= 0 && factureCout(f) > 0;
          return (
            <div key={f.id} className="border border-gray-200 rounded-xl bg-white shadow-sm overflow-hidden">
              {/* En-tête façon facture — empilé sur téléphone, sur une ligne à l'écran large. */}
              <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 space-y-2.5 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:gap-2 sm:justify-between">
                <div className="flex items-start justify-between gap-3 sm:items-center sm:justify-start min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <button onClick={() => toggleExpand(f.id)}
                      className="p-1.5 -ml-1.5 rounded-lg text-gray-500 hover:bg-gray-200 transition shrink-0"
                      title={expanded.has(f.id) ? 'Masquer le contenu' : 'Voir le contenu'}>
                      {expanded.has(f.id) ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900 whitespace-nowrap leading-tight">{f.ref}</p>
                      <p className="text-[11px] text-gray-400 whitespace-nowrap leading-tight">{f.date}</p>
                    </div>
                  </div>
                  {/* Total : en haut à droite sur téléphone. */}
                  <div className="flex items-start gap-1 shrink-0 sm:hidden">
                    <div className="text-right">
                      <p className="font-bold text-gray-900 leading-tight whitespace-nowrap">{fCout.toLocaleString('fr-FR')} DH</p>
                      <p className="text-[11px] text-gray-400 leading-tight whitespace-nowrap">{fQte} pcs</p>
                    </div>
                    <button onClick={() => deleteFacture(f.id)} className="p-1.5 -mr-1.5 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50" title="Supprimer la facture">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:mr-auto">
                  {f.datePrise && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold border bg-blue-50 text-blue-700 border-blue-200 whitespace-nowrap" title="Date de prise de la marchandise">
                      📦 Prise le {f.datePrise}
                    </span>
                  )}
                  {estRetour ? (
                    <span className="text-[11px] px-2 py-0.5 rounded-full font-bold border bg-orange-500 text-white border-orange-500 whitespace-nowrap">
                      ↩ Bon de retour · −{fRet.toLocaleString('fr-FR')} DH déduits
                    </span>
                  ) : (<>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap ${
                    ouverte ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-500 border-gray-200'
                  }`}>
                    {ouverte ? 'Ouverte' : 'Clôturée'}
                  </span>
                  {/* État du règlement, visible sans ouvrir la facture. */}
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap ${
                    solde ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : fPaye > 0 ? 'bg-amber-50 text-amber-700 border-amber-200'
                                      : 'bg-red-50 text-red-600 border-red-200'
                  }`}>
                    {solde ? 'Soldée' : fPaye > 0 ? `Reste ${fDu.toLocaleString('fr-FR')} DH` : 'Non payée'}
                  </span>
                  </>)}
                  {/* Retours rendus au fournisseur : visibles sans ouvrir le bon. */}
                  {!estRetour && (f.retours || []).length > 0 && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full font-bold border bg-red-600 text-white border-red-600 whitespace-nowrap"
                      title="Pièces retournées au fournisseur (déjà déduites du total)">
                      ↩ Retour {retoursQtyOf(f)} pcs · −{fRet.toLocaleString('fr-FR')} DH
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center [&>button]:justify-center [&>button]:py-2 sm:[&>button]:py-1.5">
                  <span className="hidden sm:inline text-xs text-gray-500 whitespace-nowrap">{fQte} pcs · <span className="font-bold text-gray-700">{fCout.toLocaleString('fr-FR')} DH</span></span>
                  {ouverte ? (
                    <>
                      <button onClick={() => { setModalItem(null); setTargetFactureId(f.id); setModalOpen(true); }}
                        className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 rounded-lg font-semibold transition flex items-center gap-1 whitespace-nowrap">
                        <Plus size={13} /> Article
                      </button>
                      <button onClick={() => cloturerFacture(f.id)}
                        className="text-xs bg-gray-800 hover:bg-gray-900 text-white px-2.5 py-1.5 rounded-lg font-semibold transition flex items-center gap-1 whitespace-nowrap">
                        <Lock size={13} /> Clôturer
                      </button>
                    </>
                  ) : estRetour ? null : (
                    <button onClick={() => rouvrirFacture(f.id)}
                      className="text-xs border border-gray-300 text-gray-600 hover:bg-gray-100 px-2.5 py-1.5 rounded-lg font-semibold transition whitespace-nowrap flex items-center gap-1">
                      Rouvrir
                    </button>
                  )}
                  <button onClick={() => setBonFactureId(f.id)}
                    title="Date de prise et photos du bon du fournisseur"
                    className={`text-xs px-2.5 py-1.5 rounded-lg font-semibold transition flex items-center gap-1 border whitespace-nowrap ${
                      (f.photos || []).length ? 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100' : 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100'
                    }`}>
                    <Camera size={13} /> {(f.photos || []).length ? `Bon (${f.photos.length})` : 'Pas de bon'}
                  </button>
                  <button onClick={() => setRetourFacture(f)}
                    className="text-xs bg-orange-500 hover:bg-orange-600 text-white px-2.5 py-1.5 rounded-lg font-semibold transition flex items-center gap-1 whitespace-nowrap">
                    <Undo2 size={13} /> Retour
                  </button>
                  {!estRetour && <button onClick={() => setPayFacture(f)}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 rounded-lg font-semibold transition flex items-center gap-1 whitespace-nowrap">
                    <Plus size={13} /> Versement
                  </button>}
                  <button onClick={() => deleteFacture(f.id)} className="hidden sm:flex p-1.5 rounded-lg text-red-400 hover:bg-red-50" title="Supprimer la facture">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {/* Lignes de la facture — visibles seulement quand la facture est ouverte à l'œil */}
              {expanded.has(f.id) && (
              <div className="sm:hidden divide-y divide-gray-100">
                {(f.items || []).length === 0 && !estRetour && (
                  <p className="px-4 py-6 text-center text-gray-400 text-xs">Facture vide — ajoutez un article.</p>
                )}
                {(f.items || []).map(it => (
                  <div key={it.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900 truncate">{it.modele}</p>
                        <p className="text-xs text-gray-500 truncate">{it.couleur || '—'}</p>
                      </div>
                      <div className="flex items-center shrink-0 -mr-1.5">
                        <button onClick={() => { setModalItem(it); setTargetFactureId(f.id); setModalOpen(true); }}
                          className="p-1.5 rounded-lg text-blue-500 hover:bg-blue-50" title="Modifier"><Pencil size={14} /></button>
                        <button onClick={() => deleteItem(f.id, it.id)}
                          className="p-1.5 rounded-lg text-red-400 hover:bg-red-50" title="Supprimer"><Trash2 size={14} /></button>
                      </div>
                    </div>
                    {(it.sizes || []).length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {(it.sizes || []).map((sz, i) => (
                          <span key={i} className="text-[11px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap bg-blue-50 text-blue-700 border-blue-200">
                            {sz.taille} : {sz.qte}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-between mt-2 text-xs">
                      <span className="text-gray-500">{itemQty(it)} pcs × {(it.prix || 0).toLocaleString('fr-FR')} DH</span>
                      <span className="font-bold text-gray-900">{itemCost(it).toLocaleString('fr-FR')} DH</span>
                    </div>
                  </div>
                ))}
              </div>
              )}
              {expanded.has(f.id) && (
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm min-w-[620px]">
                  <thead className="bg-white border-b border-gray-200">
                    <tr>
                      {['Modèle', 'Couleur(s)', 'Tailles / Qté', 'Prix U.', 'Qté', 'Total', ''].map(h => (
                        <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(f.items || []).length === 0 && !estRetour && (
                      <tr><td colSpan={7} className="px-4 py-6 text-center text-gray-400 text-xs">Facture vide — ajoutez un article.</td></tr>
                    )}
                    {(f.items || []).map((it, idx) => {
                      const q = itemQty(it);
                      return (
                        <tr key={it.id} className={idx % 2 ? 'bg-gray-50' : 'bg-white'}>
                          <td className="px-4 py-3 font-semibold text-gray-800">{it.modele}</td>
                          <td className="px-4 py-3 text-gray-600">{it.couleur || '—'}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {(it.sizes || []).length === 0 && <span className="text-gray-300 text-xs">—</span>}
                              {(it.sizes || []).map((sz, i) => (
                                <span key={i}
                                  className="text-[11px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap bg-blue-50 text-blue-700 border-blue-200"
                                  title={`Quantité prise : ${sz.qte}`}>
                                  {sz.taille} : {sz.qte}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{(it.prix || 0).toLocaleString('fr-FR')} DH</td>
                          <td className="px-4 py-3 text-blue-600 font-semibold">{q}</td>
                          <td className="px-4 py-3 text-gray-800 font-bold whitespace-nowrap">{itemCost(it).toLocaleString('fr-FR')} DH</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              <button onClick={() => { setModalItem(it); setTargetFactureId(f.id); setModalOpen(true); }}
                                className="p-1.5 rounded-lg text-blue-500 hover:bg-blue-50" title="Modifier"><Pencil size={14} /></button>
                              <button onClick={() => deleteItem(f.id, it.id)}
                                className="p-1.5 rounded-lg text-red-400 hover:bg-red-50" title="Supprimer"><Trash2 size={14} /></button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              )}

              {/* ── Règlement de la facture ── */}
              {expanded.has(f.id) && (
                <div className="border-t border-gray-200 bg-gray-50/60 px-4 py-3">
                  <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-x-6 sm:gap-y-2 mb-3">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold">Total facture</p>
                      <p className="text-sm font-bold text-gray-800">{fCout.toLocaleString('fr-FR')} DH</p>
                    </div>
                    {fRet > 0 && (
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold">Retours</p>
                        <p className="text-sm font-bold text-orange-600">−{fRet.toLocaleString('fr-FR')} DH</p>
                      </div>
                    )}
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold">Payé</p>
                      <p className="text-sm font-bold text-emerald-600">{fPaye.toLocaleString('fr-FR')} DH</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold">Reste à payer</p>
                      <p className={`text-sm font-bold ${fDu > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                        {fDu.toLocaleString('fr-FR')} DH
                      </p>
                    </div>
                    {/* Avancement du règlement, d'un coup d'œil. */}
                    <div className="col-span-3 sm:col-span-1 flex-1 min-w-[140px]">
                      <div className="h-2 rounded-full bg-gray-200 overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${fDu > 0 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                          style={{ width: `${fCout > 0 ? Math.min(100, Math.round((fPaye / fCout) * 100)) : 0}%` }} />
                      </div>
                      <p className="text-[10px] text-gray-400 mt-1">
                        {fCout > 0 ? Math.min(100, Math.round((fPaye / fCout) * 100)) : 0} % réglé
                      </p>
                    </div>
                  </div>

                  {(f.retours || []).length > 0 && (
                    <div className="space-y-1.5 mb-3">
                      <p className="text-[10px] uppercase tracking-wide text-gray-400 font-semibold">Retours au fournisseur</p>
                      {(f.retours || []).map(r => (
                        <div key={r.id} className="bg-orange-50/60 border border-orange-100 rounded-lg px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-orange-700 whitespace-nowrap">
                              −{retourMontant(r).toLocaleString('fr-FR')} DH
                            </span>
                            <span className="text-xs font-semibold text-gray-700 whitespace-nowrap">{retourQty(r)} pcs × {(parseFloat(r.prix) || 0).toLocaleString('fr-FR')} DH</span>
                            <button onClick={() => deleteRetour(f.id, r.id)}
                              className="ml-auto -mr-1.5 p-1.5 rounded-lg text-red-400 hover:bg-red-50 shrink-0" title="Supprimer ce retour">
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5 truncate">{[r.date, r.modele, r.note].filter(Boolean).join(' · ')}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {(f.paiements || []).length === 0 ? (
                    <p className="text-xs text-gray-400">Aucun versement enregistré.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {(f.paiements || []).map(p => {
                        const m = methodOf(p.methode);
                        return (
                          <div key={p.id} className="bg-white border border-gray-200 rounded-xl px-3 py-2.5 shadow-sm">
                            <div className="flex items-center gap-2">
                              <span className="text-base font-bold text-gray-900 whitespace-nowrap">
                                {(parseFloat(p.montant) || 0).toLocaleString('fr-FR')} DH
                              </span>
                              <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap ${m.color}`}>
                                {m.label}
                              </span>
                              <button onClick={() => deletePaiement(f.id, p.id)}
                                className="ml-auto -mr-1.5 p-1.5 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 shrink-0" title="Supprimer ce versement">
                                <Trash2 size={14} />
                              </button>
                            </div>
                            <div className="flex items-center gap-2 mt-1.5 min-w-0">
                              <span className="text-xs text-gray-500 whitespace-nowrap">{p.date}</span>
                              <div className="ml-auto flex items-center gap-1.5 shrink-0">
                                <RecusVersement recus={p.recus || []} onSupprimer={path => supprimerRecuVersement(f.id, p.id, path)} />
                                <AjoutRecu factureId={f.id} onAjoute={rs => ajouterRecusVersement(f.id, p.id, rs)} />
                              </div>
                            </div>
                            {/* Commentaire en entier (il peut être long : « reste 3000 DH… »). */}
                            {p.note && (
                              <p className="mt-2 text-xs text-gray-600 bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap break-words" dir="auto">
                                💬 {p.note}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-gray-400 mt-4">
        Cette page ne suit QUE les achats fournisseur : ce qui a été pris, à quel prix, et ce qui a été réglé.
        Les commandes et les livraisons n'y touchent pas — les quantités restent telles que vous les avez saisies.
        Une facture reste ouverte tant que vous n'appuyez pas sur « Clôturer » ; l'article suivant en crée alors une nouvelle.
        Ajoutez autant de versements que nécessaire (espèces, virement, chèque) : le reste à payer se met à jour tout seul.
        Une pièce défectueuse rendue s'enregistre avec « Retour » : sa quantité et son prix sont déduits de la facture et du reste à payer.
      </p>

      {bonFacture && (
        <BonFournisseurModal
          facture={bonFacture}
          onClose={() => setBonFactureId(null)}
          onDatePrise={(d) => modifierFacture(bonFacture.id, f => ({ ...f, datePrise: d }))}
          onAjouterPhotos={(ps) => modifierFacture(bonFacture.id, f => ({ ...f, photos: [...(f.photos || []), ...ps] }))}
          onRetirerPhoto={(path) => modifierFacture(bonFacture.id, f => ({ ...f, photos: (f.photos || []).filter(p => p.path !== path) }))}
        />
      )}
      {payFacture && (
        <PaiementModal
          facture={factures.find(x => x.id === payFacture.id) || payFacture}
          reste={factureNet(payFacture) - paidOf(payFacture)}
          onClose={() => setPayFacture(null)}
          onSave={(paiement) => addPaiement(payFacture.id, paiement)}
          onAjouterRecu={(paiementId, recus) => ajouterRecusVersement(payFacture.id, paiementId, recus)}
          onSupprimerRecu={(paiementId, path) => supprimerRecuVersement(payFacture.id, paiementId, path)}
        />
      )}

      {bonRetourOuvert && (
        <RetourModal facture={null} onClose={() => setBonRetourOuvert(false)} onSave={creerBonRetour} />
      )}
      {retourFacture && (
        <RetourModal
          facture={retourFacture}
          onClose={() => setRetourFacture(null)}
          onSave={(retour) => addRetour(retourFacture.id, retour)}
        />
      )}

      {modalOpen && (
        <ItemModal
          item={modalItem}
          datePriseInitiale={(factures.find(f => f.id === (targetFactureId || openFacture?.id)) || {}).datePrise}
          onClose={() => { setModalOpen(false); setModalItem(null); setTargetFactureId(null); }}
          onSave={saveItem}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value, color, hint }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-sm">
      <p className="text-[11px] text-gray-400 uppercase font-semibold mb-1">{label}</p>
      <p className={`text-lg font-bold ${color}`}>{value}</p>
      {hint && <p className="text-[10px] text-gray-400 mt-0.5">{hint}</p>}
    </div>
  );
}
