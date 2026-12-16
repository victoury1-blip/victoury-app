import { memo, useEffect, useMemo, useState } from 'react';
import { Download, Landmark } from 'lucide-react';
import * as XLSX from 'xlsx';
import { rapportTrimestriel, trimestreDe, PLAFOND_ANNUEL } from '../lib/rapportTrimestriel';
import { anneesDisponibles } from '../lib/rapportAnnuel';
import { loadFactures } from '../data/factures';
import { cloudGet } from '../lib/cloudSettings';
import useProducts from '../hooks/useProducts';

const dh = (n) => `${Math.round(n).toLocaleString('fr-MA')} DH`;
const dh2 = (n) => `${(Math.round(n * 100) / 100).toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DH`;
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

  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5">
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-base font-semibold text-slate-700 flex-1 flex items-center gap-2">
          <Landmark size={16} className="text-indigo-500" /> Déclaration trimestrielle (auto-entrepreneur)
        </h2>
        <select value={trimestre} onChange={e => setTrimestre(Number(e.target.value))}
          className="px-2 py-1.5 rounded-lg text-sm border border-slate-200 bg-white">
          {[1, 2, 3, 4].map(t => <option key={t} value={t}>T{t}</option>)}
        </select>
        <select value={annee} onChange={e => setAnnee(Number(e.target.value))}
          className="px-2 py-1.5 rounded-lg text-sm border border-slate-200 bg-white">
          {annees.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <button onClick={exporter}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-emerald-50 text-emerald-700 border border-emerald-100 hover:bg-emerald-100">
          <Download size={14} /> Excel
        </button>
      </div>
      <p className="text-xs text-slate-400 mt-0.5">
        {r.libelle} — à déclarer et payer avant le <strong className="text-slate-600">{dateFr(r.echeance)}</strong>
        {enCours ? ' (trimestre en cours, pas encore terminé)' : joursRestants >= 0 ? ` (dans ${joursRestants} j)` : ''}
      </p>

      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 px-4 py-3">
          <div className="text-xs text-slate-500">Chiffre d'affaires encaissé à déclarer</div>
          <div className="text-2xl font-bold text-indigo-700 tabular-nums">{dh2(r.ca)}</div>
          <div className="text-xs text-slate-500">{r.livrees} livrées · {r.echecs} retours · {r.commandes} commandes</div>
        </div>
        <div className="rounded-xl bg-amber-50/70 border border-amber-100 px-4 py-3">
          <div className="text-xs text-slate-500">Impôt à payer (0,5 %)</div>
          <div className="text-2xl font-bold text-amber-700 tabular-nums">{dh2(r.impot)}</div>
          <div className="text-xs text-slate-500">+ cotisation CNSS/AMO selon votre tranche</div>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex justify-between text-xs text-slate-500">
          <span>Plafond annuel {annee} : {dh(r.caCumule)} / {dh(PLAFOND_ANNUEL)}</span>
          <span className={plafondPct >= 80 ? 'text-red-600 font-semibold' : ''}>{plafondPct} %</span>
        </div>
        <div className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden">
          <div className={`h-full ${plafondPct >= 80 ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${plafondPct}%` }} />
        </div>
        {plafondPct >= 80 && (
          <p className="mt-1 text-xs text-red-600">Proche du plafond de 500 000 DH : au-delà, le statut auto-entrepreneur ne convient plus — voir un comptable.</p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs">
              <tr>
                <th className="text-left px-3 py-2 font-medium">Livreur</th>
                <th className="text-right px-3 py-2 font-medium">Livrés</th>
                <th className="text-right px-3 py-2 font-medium">Retours</th>
                <th className="text-right px-3 py-2 font-medium">CA</th>
                <th className="text-right px-3 py-2 font-medium">Frais</th>
              </tr>
            </thead>
            <tbody>
              {r.livreurs.map((l, i) => (
                <tr key={l.livreur} className={i % 2 ? 'bg-gray-50' : 'bg-white'}>
                  <td className="px-3 py-1.5">{l.livreur}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{l.livrees}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{l.echecs}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums font-medium">{dh(l.ca)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{dh(l.frais)}</td>
                </tr>
              ))}
              {!r.livreurs.length && (
                <tr><td colSpan={5} className="px-3 py-4 text-center text-xs text-slate-300">Aucune commande sur ce trimestre</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm">
          <table className="w-full text-sm">
            <tbody>
              {[
                ['Frais de livraison (factures)', r.depenses.fraisLivraison],
                ['Publicité (Facebook / TikTok)', r.depenses.publicite],
                ['Autres dépenses', r.depenses.autres],
                ['Achat marchandise vendue (estimé)', r.depenses.achats],
              ].map(([lib, v], i) => (
                <tr key={lib} className={i % 2 ? 'bg-gray-50' : 'bg-white'}>
                  <td className="px-3 py-1.5 text-slate-600">{lib}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{dh(v)}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold text-slate-700 border-t border-slate-200">
                <td className="px-3 py-2">Total dépenses</td>
                <td className="px-3 py-2 text-right tabular-nums">{dh(r.depenses.total)}</td>
              </tr>
              <tr className="bg-emerald-50 font-semibold text-emerald-700">
                <td className="px-3 py-2">Résultat estimé</td>
                <td className="px-3 py-2 text-right tabular-nums">{dh(r.resultat)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <p className="mt-2 text-[11px] text-slate-400">
        L'impôt se calcule sur le CA encaissé, sans déduire les dépenses : elles servent au suivi et au comptable.
        L'Excel contient le registre des recettes (chaque encaissement) à conserver avec les factures du livreur.
      </p>
    </div>
  );
}

export default memo(RapportTrimestriel);
