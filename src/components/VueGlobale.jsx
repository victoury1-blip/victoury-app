import { useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { Package, CheckCircle2, XCircle } from 'lucide-react';
import { vueGlobale } from '../lib/vueGlobale';

/* Vue globale du tableau de bord (à la manière de Volcano) : courbe par jour
   des colis sortis / livrés / refusés, 3 totaux, top 10 villes et produits
   livrés. Chargée à part (recharts est lourd) depuis Dashboard.jsx. */

const PERIODES = [
  { id: 90, label: '3 mois' },
  { id: 365, label: '1 an' },
  { id: 0, label: 'Tout' },
];

const fmtJour = (k) => {
  const [a, m, j] = k.split('-');
  return `${j}/${m}/${a.slice(2)}`;
};

function Carte({ icone: Icone, titre, valeur, sous, couleur }) {
  return (
    <div className={`rounded-2xl p-5 text-white text-center shadow-sm ${couleur}`}>
      <p className="text-xs font-bold tracking-wide uppercase flex items-center justify-center gap-1.5 opacity-90">
        <Icone size={14} /> {titre}
      </p>
      <p className="text-4xl font-black mt-2 tabular-nums">{valeur.toLocaleString('fr-MA')}</p>
      <p className="text-xs mt-1 opacity-90">{sous}</p>
    </div>
  );
}

function Top({ titre, lignes, colonne, couleurBadge }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
      <h2 className="font-bold text-gray-800 mb-3">{titre}</h2>
      {lignes.length === 0 ? (
        <p className="py-6 text-center text-gray-300 text-sm">Aucune donnée</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase text-gray-400 border-b border-gray-100">
              <th className="text-left py-2 w-8">#</th>
              <th className="text-left py-2">{colonne}</th>
              <th className="text-right py-2">Nb</th>
              <th className="text-right py-2 w-16">%</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={l.nom} className={i % 2 ? 'bg-gray-50' : 'bg-white'}>
                <td className="py-1.5 text-gray-400">{i + 1}</td>
                <td className="py-1.5 text-gray-800 truncate max-w-[10rem]">{l.nom}</td>
                <td className="py-1.5 text-right">
                  <span className={`text-[11px] font-bold text-white rounded px-1.5 py-0.5 ${couleurBadge}`}>{l.nb}</span>
                </td>
                <td className="py-1.5 text-right text-gray-600 tabular-nums">{String(l.pct).replace('.', ',')}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function VueGlobale({ orders }) {
  const [periode, setPeriode] = useState(365);
  const v = useMemo(() => {
    if (!periode) return vueGlobale(orders);
    const depuis = new Date();
    depuis.setDate(depuis.getDate() - periode);
    const cle = `${depuis.getFullYear()}-${String(depuis.getMonth() + 1).padStart(2, '0')}-${String(depuis.getDate()).padStart(2, '0')}`;
    // Graphe, totaux et tops : tout est recalculé sur la période choisie.
    return vueGlobale(filtrerPeriode(orders, cle));
  }, [orders, periode]);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
          <h2 className="font-bold text-gray-800">Vue globale des colis</h2>
          <div className="flex bg-gray-100 rounded-lg p-0.5">
            {PERIODES.map(p => (
              <button key={p.id} onClick={() => setPeriode(p.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium ${periode === p.id ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500'}`}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={v.jours} margin={{ top: 5, right: 8, left: -22, bottom: 0 }}>
            <CartesianGrid stroke="#f1f5f9" vertical={false} />
            <XAxis dataKey="jour" tickFormatter={fmtJour} tick={{ fontSize: 10 }} minTickGap={40} />
            <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
            <Tooltip labelFormatter={fmtJour} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="sorties" name="Sorties (total)" stroke="#8b5cf6" dot={false} strokeWidth={1.5} />
            <Line type="monotone" dataKey="livrees" name="Livrées & changées" stroke="#22c55e" dot={false} strokeWidth={1.5} />
            <Line type="monotone" dataKey="echecs" name="Refusées & annulées" stroke="#ef4444" dot={false} strokeWidth={1.5} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Carte icone={Package} titre="Total sorties" valeur={v.sorties} sous="Colis expédiés" couleur="bg-gradient-to-br from-blue-600 to-indigo-800" />
        <Carte icone={CheckCircle2} titre="Livrées & changées" valeur={v.livrees} sous={`${v.tauxSucces}% de succès`} couleur="bg-green-600" />
        <Carte icone={XCircle} titre="Refusées & annulées" valeur={v.echecs} sous={`${v.tauxEchec}% d'échec`} couleur="bg-red-600" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
        <Top titre="Top 10 villes (livrées)" colonne="Ville" lignes={v.topVilles} couleurBadge="bg-blue-600" />
        <Top titre="Top 10 produits (livrés)" colonne="Produit" lignes={v.topProduits} couleurBadge="bg-green-600" />
      </div>
    </div>
  );
}

function filtrerPeriode(orders, depuisCle) {
  return (orders || []).filter(o => {
    const d = jourDe(o);
    return d && d >= depuisCle;
  });
}

function jourDe(o) {
  const s = String(o?.dateAdded || '');
  let m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if (o?.createdAt) {
    const d = new Date(o.createdAt);
    if (!isNaN(d)) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return null;
}
