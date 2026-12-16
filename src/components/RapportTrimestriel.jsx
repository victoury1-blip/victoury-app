import { memo, useEffect, useMemo, useState } from 'react';
import { Download, Landmark } from 'lucide-react';
import * as XLSX from 'xlsx';
import { rapportTrimestriel, trimestreDe, PLAFOND_ANNUEL } from '../lib/rapportTrimestriel';
import { anneesDisponibles } from '../lib/rapportAnnuel';
import { loadFactures } from '../data/factures';
import { cloudGet } from '../lib/cloudSettings';
import useProducts from '../hooks/useProducts';

const groupe = (n, dec = 0) => n.toFixed(dec).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const dh = (n) => `${groupe(Math.round(n))} DH`;
const dh2 = (n) => `${groupe(Math.round(n * 100) / 100, 2)} DH`;
const dateFr = (d) => d.toLocaleDateString('fr-MA', { day: '2-digit', month: 'long', year: 'numeric' });

function lireLocal(cle, defaut) {
  try { return JSON.parse(localStorage.getItem(cle) || 'null') ?? defaut; } catch { return defaut; }
}

/* Déclaration trimestrielle auto-entrepreneur : CA encaissé à déclarer,
   impôt 0,5 %, et le détail (livreurs, dépenses, registre des encaissements)
   à garder pour le comptable. */
function RapportTrimestriel({ orders }) {
  const maintenant = new Date();
  // Par défaut : le dernier trimestre TERMINÉ (celui qu'on déclare).
  const tCourant = trimestreDe(maintenant);
  const defaut = tCourant === 1 ? { a: maintenant.getFullYear() - 1, t: 4 } : { a: maintenant.getFullYear(), t: tCourant - 1 };
  const annees = useMemo(() => anneesDisponibles(orders), [orders]);
  const [annee, setAnnee] = useState(defaut.a);
  const [trimestre, setTrimestre] = useState(defaut.t);

  const [factures, setFactures] = useState(() => loadFactures());
  const [depenses, setDepenses] = useState(() => lireLocal('ad_transfers', []));
  useEffect(() => {
    cloudGet('victoury_factures').then(v => { if (Array.isArray(v) && v.length) setFactures(v); }).catch(() => {});
    cloudGet('ad_transfers').then(v => { if (Array.isArray(v) && v.length) setDepenses(v); }).catch(() => {});
  }, []);

  const { products } = useProducts();
  const coutUnitaire = useMemo(() => {
    const liste = (products || []).map(p => ({ n: (p.name || '').trim().toLowerCase(), c: parseFloat(p.prixAchat || p.purchasePrice || 0) || 0 }));
    return (nom) => {
      const n = (nom || '').trim().toLowerCase();
      const p = liste.find(x => x.n === n) || liste.find(x => x.n && (n.includes(x.n) || x.n.includes(n)));
      return p ? p.c : 0;
    };
  }, [products]);

  const r = useMemo(() => rapportTrimestriel({ orders, annee, trimestre, factures, depenses, coutUnitaire }),
    [orders, annee, trimestre, factures, depenses, coutUnitaire]);

  const enCours = annee === maintenant.getFullYear() && trimestre === tCourant;
  const joursRestants = Math.ceil((r.echeance - maintenant) / 86400000);

  function exporter() {
    const resume = [
      { Rubrique: 'Période', Valeur: r.libelle },
      { Rubrique: 'Date limite de déclaration et paiement', Valeur: dateFr(r.echeance) },
      { Rubrique: 'Commandes reçues', Valeur: r.commandes },
      { Rubrique: 'Commandes livrées (encaissées)', Valeur: r.livrees },
      { Rubrique: 'Retours / refus', Valeur: r.echecs },
      { Rubrique: "Chiffre d'affaires encaissé à déclarer (DH)", Valeur: Math.round(r.ca * 100) / 100 },
      { Rubrique: 'Impôt 0,5 % (DH)', Valeur: r.impot },
      { Rubrique: 'Frais de livraison (DH)', Valeur: Math.round(r.depenses.fraisLivraison) },
      { Rubrique: 'Publicité (DH)', Valeur: Math.round(r.depenses.publicite) },
      { Rubrique: 'Autres dépenses (DH)', Valeur: Math.round(r.depenses.autres) },
      { Rubrique: "Achat marchandise vendue, estimé (DH)", Valeur: Math.round(r.depenses.achats) },
      { Rubrique: 'Résultat estimé (DH)', Valeur: Math.round(r.resultat) },
      { Rubrique: `CA cumulé ${annee} à fin du trimestre (DH)`, Valeur: Math.round(r.caCumule) },
      { Rubrique: `Part du plafond ${PLAFOND_ANNUEL.toLocaleString('fr-MA')} DH`, Valeur: `${Math.round(r.partPlafond * 100)} %` },
    ];
    const parMois = r.mois.map(m => ({ Mois: m.nom, Commandes: m.commandes, 'Livrées': m.livrees, 'CA encaissé (DH)': Math.round(m.ca) }));
    const parLivreur = r.livreurs.map(l => ({
      Livreur: l.livreur, 'Envoyés': l.envoyes, 'Livrés': l.livrees, 'Retours': l.echecs,
      'CA encaissé (DH)': Math.round(l.ca), 'Frais livraison (DH)': Math.round(l.frais),
    }));
    const registre = r.encaissements.map(e => ({
      Date: e.date, Commande: e.id, Client: e.client, Ville: e.ville, Livreur: e.livreur, 'Montant (DH)': e.montant,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resume), 'Résumé');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(parMois), 'Par mois');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(parLivreur), 'Par livreur');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(registre), 'Registre recettes');
    XLSX.writeFile(wb, `victoury-declaration-T${trimestre}-${annee}.xlsx`);
  }

  const plafondPct = Math.min(100, Math.round(r.partPlafond * 100));
  const livreurs = r.livreurs.filter(l => l.livrees || l.echecs || l.frais);
  const lignesDepenses = [
    ['Livraison', r.depenses.fraisLivraison, 'bg-orange-400'],
    ['Publicité', r.depenses.publicite, 'bg-blue-500'],
    ['Marchandise (estimé)', r.depenses.achats, 'bg-violet-500'],
    ['Autres', r.depenses.autres, 'bg-slate-400'],
  ];
  const maxDep = Math.max(1, ...lignesDepenses.map(x => x[1]));

  return (
    <section className="bg-white rounded-2xl border border-slate-200/70 shadow-sm overflow-hidden mb-16 sm:mb-0">
      {/* En-tête */}
      <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-slate-100">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Landmark size={12} /> Auto-entrepreneur
            </p>
            <h2 className="text-lg font-semibold text-slate-800 leading-tight mt-0.5">Déclaration trimestrielle</h2>
          </div>
          <button onClick={exporter} aria-label="Exporter en Excel"
            className="shrink-0 flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-800">
            <Download size={14} /> Excel
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 grid grid-cols-4 p-0.5 rounded-lg bg-slate-100">
            {[1, 2, 3, 4].map(t => (
              <button key={t} onClick={() => setTrimestre(t)}
                className={`h-8 rounded-md text-sm font-medium transition ${trimestre === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
                T{t}
              </button>
            ))}
          </div>
          <select value={annee} onChange={e => setAnnee(Number(e.target.value))}
            className="h-9 px-2 rounded-lg text-sm border border-slate-200 bg-white text-slate-700">
            {annees.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {/* Montant à déclarer */}
        <div className="rounded-xl bg-slate-900 text-white p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">{r.libelle.replace(/^T\d \d{4} /, '').replace(/[()]/g, '')} {annee}</span>
            <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${enCours ? 'bg-slate-700 text-slate-300' : joursRestants >= 0 ? 'bg-amber-400/20 text-amber-300' : 'bg-slate-700 text-slate-400'}`}>
              {enCours ? 'En cours' : joursRestants >= 0 ? `J-${joursRestants}` : 'Échu'}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-3">Chiffre d'affaires à déclarer</p>
          <p className="text-3xl font-semibold tabular-nums tracking-tight">{dh2(r.ca)}</p>
          <div className="mt-4 grid grid-cols-2 divide-x divide-slate-700 border-t border-slate-700 pt-3">
            <div className="pr-3">
              <p className="text-[11px] text-slate-400">Impôt 0,5 %</p>
              <p className="text-base font-semibold tabular-nums text-amber-300 whitespace-nowrap">{dh2(r.impot)}</p>
            </div>
            <div className="pl-3">
              <p className="text-[11px] text-slate-400">Date limite</p>
              <p className="text-base font-semibold whitespace-nowrap">{dateFr(r.echeance)}</p>
            </div>
          </div>
        </div>

        {/* Activité */}
        <div className="grid grid-cols-3 gap-2">
          {[
            ['Commandes', r.commandes, 'text-slate-800'],
            ['Livrées', r.livrees, 'text-emerald-600'],
            ['Retours', r.echecs, 'text-rose-600'],
          ].map(([lib, v, c]) => (
            <div key={lib} className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5">
              <p className="text-[11px] text-slate-500">{lib}</p>
              <p className={`text-xl font-semibold tabular-nums ${c}`}>{v.toLocaleString('fr-FR')}</p>
            </div>
          ))}
        </div>

        {/* Plafond */}
        <div>
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-slate-500">Plafond {annee}</span>
            <span className="tabular-nums text-slate-600 whitespace-nowrap">
              <strong className={plafondPct >= 80 ? 'text-rose-600' : 'text-slate-800'}>{dh(r.caCumule)}</strong> / {dh(PLAFOND_ANNUEL)}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
            <div className={`h-full rounded-full ${plafondPct >= 80 ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${plafondPct}%` }} />
          </div>
          {plafondPct >= 80 && (
            <p className="mt-1.5 text-xs text-rose-600">{plafondPct} % du plafond : au-delà de 500 000 DH, le statut ne convient plus. Voir un comptable.</p>
          )}
        </div>

        {/* Livreurs */}
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Par livreur</h3>
          <div className="rounded-xl border border-slate-100 divide-y divide-slate-100">
            {livreurs.map(l => (
              <div key={l.livreur} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">{l.livreur}</p>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    {l.livrees} livrés · {l.echecs} retours{l.frais ? ` · frais ${dh(l.frais)}` : ''}
                  </p>
                </div>
                <p className="text-sm font-semibold tabular-nums text-slate-800 whitespace-nowrap">{dh(l.ca)}</p>
              </div>
            ))}
            {!livreurs.length && <p className="px-3 py-4 text-center text-xs text-slate-300">Aucune commande sur ce trimestre</p>}
          </div>
        </div>

        {/* Dépenses */}
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Dépenses du trimestre</h3>
          <div className="rounded-xl border border-slate-100 p-3 space-y-2.5">
            {lignesDepenses.map(([lib, v, couleur]) => (
              <div key={lib}>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-600">{lib}</span>
                  <span className="tabular-nums text-slate-800 whitespace-nowrap">{dh(v)}</span>
                </div>
                <div className="mt-1 h-1 rounded-full bg-slate-100 overflow-hidden">
                  <div className={`h-full rounded-full ${couleur}`} style={{ width: `${Math.round((v / maxDep) * 100)}%` }} />
                </div>
              </div>
            ))}
            <div className="pt-2.5 mt-1 border-t border-slate-100 flex justify-between text-sm">
              <span className="text-slate-500">Total dépenses</span>
              <span className="tabular-nums font-medium text-slate-800 whitespace-nowrap">{dh(r.depenses.total)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="font-semibold text-slate-800">Résultat estimé</span>
              <span className={`tabular-nums font-semibold whitespace-nowrap ${r.resultat >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{dh(r.resultat)}</span>
            </div>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-slate-400">
          L'impôt porte sur le chiffre d'affaires encaissé, sans déduire les dépenses. L'Excel contient le registre des recettes à conserver avec les factures du livreur.
        </p>
      </div>
    </section>
  );
}

export default memo(RapportTrimestriel);
