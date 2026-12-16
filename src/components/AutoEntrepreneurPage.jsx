import { useEffect, useMemo, useState } from 'react';
import { Download, Landmark, Receipt, CalendarClock, Gauge, Truck, Wallet, CheckCircle2, ChevronDown } from 'lucide-react';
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

function KpiCard({ label, value, subtitle, color, icon: Icon, progress }) {
  return (
    <div className={`bg-white border-l-4 ${color.border} rounded-xl p-5 shadow-sm`}>
      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1.5">
        <Icon size={13} className={color.icon} /> {label}
      </div>
      <div className={`text-2xl font-black mt-2 tabular-nums whitespace-nowrap ${color.text}`}>{value}</div>
      {subtitle && <div className="text-xs text-gray-500 mt-1">{subtitle}</div>}
      {progress !== undefined && (
        <div className="mt-3 h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div className={`h-full rounded-full ${color.bar}`} style={{ width: `${Math.min(Math.max(progress, 0), 100)}%` }} />
        </div>
      )}
    </div>
  );
}

const C = {
  indigo: { border: 'border-indigo-500', icon: 'text-indigo-500', text: 'text-indigo-700', bar: 'bg-indigo-500' },
  amber:  { border: 'border-amber-500', icon: 'text-amber-500', text: 'text-amber-700', bar: 'bg-amber-500' },
  slate:  { border: 'border-slate-500', icon: 'text-slate-500', text: 'text-slate-800', bar: 'bg-slate-500' },
  green:  { border: 'border-emerald-500', icon: 'text-emerald-500', text: 'text-emerald-700', bar: 'bg-emerald-500' },
  red:    { border: 'border-rose-500', icon: 'text-rose-500', text: 'text-rose-700', bar: 'bg-rose-500' },
};

/* Page Auto-entrepreneur : déclaration trimestrielle (CA encaissé, impôt
   0,5 %), détail par livreur et dépenses, registre des recettes en Excel,
   et le rappel des obligations. Même présentation que la page Profit. */
export default function AutoEntrepreneurPage({ orders = [] }) {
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
    resume.push(
      { Rubrique: "CA des commandes saisies dans l'appli (DH)", Valeur: Math.round(r.sources.app.ca) },
      { Rubrique: 'CA des commandes importées de Google Sheets (DH)', Valeur: Math.round(r.sources.sheet.ca) },
    );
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
    ['Frais de livraison (factures)', r.depenses.fraisLivraison, 'bg-orange-400'],
    ['Publicité (Facebook / TikTok)', r.depenses.publicite, 'bg-blue-500'],
    ['Achat marchandise vendue (estimé)', r.depenses.achats, 'bg-violet-500'],
    ['Autres dépenses', r.depenses.autres, 'bg-slate-400'],
  ];
  const maxDep = Math.max(1, ...lignesDepenses.map(x => x[1]));
  const [voirRegistre, setVoirRegistre] = useState(false);
  const statutEcheance = enCours ? 'Trimestre en cours' : joursRestants >= 0 ? `Plus que ${joursRestants} jour${joursRestants > 1 ? 's' : ''}` : 'Date passée';

  return (
    <div className="flex flex-col h-full bg-gray-50 overflow-auto">
      {/* Hero */}
      <div className="bg-gradient-to-r from-slate-800 via-indigo-800 to-indigo-700 px-6 sm:px-8 py-7 text-white">
        <div className="flex items-center gap-3 mb-1">
          <Landmark size={24} />
          <h1 className="text-xl sm:text-2xl font-black">Auto-entrepreneur</h1>
        </div>
        <p className="text-indigo-200 text-sm">Déclaration trimestrielle du chiffre d'affaires</p>
      </div>

      {/* Filtres */}
      <div className="bg-white border-b px-4 sm:px-6 py-4 flex flex-wrap items-end gap-3 sm:gap-4">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Trimestre :</label>
          <div className="flex gap-2">
            {[1, 2, 3, 4].map(t => (
              <button key={t} onClick={() => setTrimestre(t)}
                className={trimestre === t
                  ? 'px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white border border-indigo-600'
                  : 'px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm hover:bg-gray-50'}>
                T{t}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Année :</label>
          <select value={annee} onChange={e => setAnnee(Number(e.target.value))}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white">
            {annees.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <button onClick={exporter}
          className="flex items-center gap-1.5 px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-semibold hover:bg-green-700">
          <Download size={13} /> Exporter Excel
        </button>
      </div>

      <div className="flex-1 p-4 sm:p-6 space-y-6 pb-24">
        <p className="text-sm text-gray-500">
          <b className="text-gray-800">{r.libelle}</b> — à déclarer et payer avant le <b className="text-gray-800">{dateFr(r.echeance)}</b>.
        </p>

        {/* KPI */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <KpiCard icon={Receipt} color={C.indigo} label="CA à déclarer" value={dh2(r.ca)}
            subtitle={`${r.livrees} commandes livrées`} />
          <KpiCard icon={Wallet} color={C.amber} label="Impôt à payer (0,5 %)" value={dh2(r.impot)}
            subtitle="+ cotisation CNSS / AMO" />
          <KpiCard icon={CalendarClock} color={C.slate} label="Date limite" value={dateFr(r.echeance)}
            subtitle={statutEcheance} />
          <KpiCard icon={Gauge} color={plafondPct >= 80 ? C.red : C.green} label={`Plafond ${annee}`}
            value={`${plafondPct} %`} subtitle={`${dh(r.caCumule)} sur ${dh(PLAFOND_ANNUEL)}`} progress={plafondPct} />
        </div>

        {plafondPct >= 80 && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <b>Plafond bientôt atteint.</b> Au-delà de 500 000 DH par an, le statut auto-entrepreneur ne convient plus :
            prévoir le passage à un autre régime avec un comptable.
          </div>
        )}

        {/* Origine des commandes */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100">
          <div className="px-5 py-4 border-b border-gray-100">
            <h2 className="font-bold text-gray-800">Origine des commandes</h2>
            <p className="text-xs text-gray-400 mt-0.5">Les deux sont comptées dans le CA à déclarer.</p>
          </div>
          <div className="grid grid-cols-2 divide-x divide-gray-100">
            {[
              ['Saisies dans l\'appli', r.sources.app, 'text-indigo-700'],
              ['Importées de Google Sheets', r.sources.sheet, 'text-emerald-700'],
            ].map(([lib, x, c]) => (
              <div key={lib} className="p-4 sm:p-5">
                <p className="text-xs text-gray-500">{lib}</p>
                <p className={`text-lg sm:text-xl font-black tabular-nums whitespace-nowrap mt-1 ${c}`}>{dh(x.ca)}</p>
                <p className="text-xs text-gray-500 tabular-nums mt-0.5">{x.livrees} livrées / {x.commandes} cmd</p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Par livreur */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-2">
              <Truck size={16} className="text-orange-500" />
              <h2 className="font-bold text-gray-800">Par société de livraison</h2>
            </div>
            <div className="divide-y divide-gray-100">
              {livreurs.map(l => (
                <div key={l.livreur} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-800 truncate">{l.livreur}</p>
                    <p className="text-xs text-gray-500 tabular-nums">
                      {l.livrees} livrés · {l.echecs} retours{l.frais ? ` · frais ${dh(l.frais)}` : ''}
                    </p>
                  </div>
                  <p className="text-sm font-bold tabular-nums text-gray-800 whitespace-nowrap">{dh(l.ca)}</p>
                </div>
              ))}
              {!livreurs.length && <p className="px-5 py-6 text-center text-sm text-gray-400">Aucune commande sur ce trimestre</p>}
            </div>
          </div>

          {/* Dépenses */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-2">
              <Wallet size={16} className="text-blue-500" />
              <h2 className="font-bold text-gray-800">Dépenses du trimestre</h2>
            </div>
            <div className="p-5 space-y-3">
              {lignesDepenses.map(([lib, v, couleur]) => (
                <div key={lib}>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">{lib}</span>
                    <span className="tabular-nums font-medium text-gray-800 whitespace-nowrap">{dh(v)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                    <div className={`h-full rounded-full ${couleur}`} style={{ width: `${Math.round((v / maxDep) * 100)}%` }} />
                  </div>
                </div>
              ))}
              <div className="pt-3 border-t border-gray-100 flex justify-between text-sm">
                <span className="text-gray-500">Total dépenses</span>
                <span className="tabular-nums font-semibold text-gray-800 whitespace-nowrap">{dh(r.depenses.total)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="font-bold text-gray-800">Résultat estimé</span>
                <span className={`tabular-nums font-bold whitespace-nowrap ${r.resultat >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{dh(r.resultat)}</span>
              </div>
              <p className="text-xs text-gray-400">L'impôt se calcule sur le CA encaissé, sans déduire ces dépenses.</p>
            </div>
          </div>
        </div>

        {/* Par mois */}
        <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
              <tr>
                <th className="text-left px-3 sm:px-4 py-2.5 font-semibold">Mois</th>
                <th className="text-right px-3 sm:px-4 py-2.5 font-semibold">Cmd</th>
                <th className="text-right px-3 sm:px-4 py-2.5 font-semibold">Livrées</th>
                <th className="text-right px-3 sm:px-4 py-2.5 font-semibold">CA</th>
              </tr>
            </thead>
            <tbody>
              {r.mois.map((m, i) => (
                <tr key={m.nom} className={i % 2 ? 'bg-gray-50' : 'bg-white'}>
                  <td className="px-3 sm:px-4 py-2">{m.nom}</td>
                  <td className="px-3 sm:px-4 py-2 text-right tabular-nums">{m.commandes}</td>
                  <td className="px-3 sm:px-4 py-2 text-right tabular-nums">{m.livrees}</td>
                  <td className="px-3 sm:px-4 py-2 text-right tabular-nums font-medium whitespace-nowrap">{dh(m.ca)}</td>
                </tr>
              ))}
              <tr className="bg-indigo-50 font-bold text-gray-800 border-t border-gray-200">
                <td className="px-3 sm:px-4 py-2.5">Total</td>
                <td className="px-3 sm:px-4 py-2.5 text-right tabular-nums">{r.commandes}</td>
                <td className="px-3 sm:px-4 py-2.5 text-right tabular-nums">{r.livrees}</td>
                <td className="px-3 sm:px-4 py-2.5 text-right tabular-nums whitespace-nowrap">{dh(r.ca)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Registre des recettes */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100">
          <button onClick={() => setVoirRegistre(v => !v)} className="w-full px-5 py-4 flex items-center gap-2 text-left">
            <Receipt size={16} className="text-indigo-500" />
            <h2 className="font-bold text-gray-800 flex-1">Registre des recettes ({r.encaissements.length})</h2>
            <ChevronDown size={16} className={`text-gray-400 transition-transform ${voirRegistre ? 'rotate-180' : ''}`} />
          </button>
          {voirRegistre && (
            <div className="border-t border-gray-100 max-h-96 overflow-auto">
              <table className="w-full text-sm">
                <tbody>
                  {r.encaissements.map((e, i) => (
                    <tr key={e.id} className={i % 2 ? 'bg-gray-50' : 'bg-white'}>
                      <td className="px-4 py-2 text-gray-500 tabular-nums whitespace-nowrap">{e.date.split('-').reverse().join('/')}</td>
                      <td className="px-4 py-2">
                        <div className="font-medium text-gray-800">{e.client || '—'}</div>
                        <div className="text-xs text-gray-400">{e.id} · {e.ville}</div>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums font-medium whitespace-nowrap">{dh(e.montant)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Rappel des obligations */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5">
          <h2 className="font-bold text-gray-800 mb-3">À faire chaque trimestre</h2>
          <ul className="space-y-2 text-sm text-gray-600">
            {[
              'Déclarer le chiffre d\'affaires encaissé sur rn.ae.gov.ma (ou chez Barid Al-Maghrib), même s\'il est à 0.',
              'Payer l\'impôt de 0,5 % et la cotisation CNSS / AMO avant la date limite.',
              'Garder l\'Excel (registre des recettes) avec les factures du livreur et les achats de marchandise.',
              'Surveiller le plafond de 500 000 DH par an.',
            ].map(t => (
              <li key={t} className="flex gap-2"><CheckCircle2 size={16} className="text-emerald-500 shrink-0 mt-0.5" /> {t}</li>
            ))}
          </ul>
          <p className="text-xs text-gray-400 mt-3">Montants indicatifs, à vérifier avec un comptable avant la déclaration.</p>
        </div>
      </div>
    </div>
  );
}
