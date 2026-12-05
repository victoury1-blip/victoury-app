import { memo, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { rapportAnnuel, anneesDisponibles } from '../lib/rapportAnnuel';

const dh = (n) => `${Math.round(n).toLocaleString('fr-MA')} DH`;

/* Chiffre d'affaires de l'année, mois par mois — à donner au comptable. */
function RapportAnnuel({ orders }) {
  const annees = useMemo(() => anneesDisponibles(orders), [orders]);
  const [annee, setAnnee] = useState(new Date().getFullYear());
  const r = useMemo(() => rapportAnnuel(orders, annee), [orders, annee]);

  function exporter() {
    const lignes = r.mois.map(m => ({
      Mois: m.nom, Commandes: m.commandes, 'Livrées': m.livrees, "Chiffre d'affaires (DH)": Math.round(m.ca),
    }));
    lignes.push({ Mois: 'TOTAL', Commandes: r.total.commandes, 'Livrées': r.total.livrees, "Chiffre d'affaires (DH)": Math.round(r.total.ca) });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lignes), `CA ${annee}`);
    XLSX.writeFile(wb, `victoury-chiffre-affaires-${annee}.xlsx`);
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5">
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-base font-semibold text-slate-700 flex-1">Chiffre d'affaires annuel</h2>
        <select value={annee} onChange={e => setAnnee(Number(e.target.value))}
          className="px-2 py-1.5 rounded-lg text-sm border border-slate-200 bg-white">
          {annees.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <button onClick={exporter}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-emerald-50 text-emerald-700 border border-emerald-100 hover:bg-emerald-100">
          <Download size={14} /> Excel
        </button>
      </div>
      <p className="text-xs text-slate-400 mt-0.5">Commandes livrées / échanges, par date de la commande — pour le comptable.</p>

      <div className="mt-3 rounded-xl bg-emerald-50/60 border border-emerald-100 px-4 py-3">
        <div className="text-2xl font-bold text-emerald-700 tabular-nums">{dh(r.total.ca)}</div>
        <div className="text-xs text-slate-500">{r.total.livrees} livrées sur {r.total.commandes} commandes en {annee}</div>
      </div>

      <div className="mt-3 border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs">
            <tr>
              <th className="text-left px-3 py-2 font-medium">Mois</th>
              <th className="text-right px-3 py-2 font-medium">Cmd</th>
              <th className="text-right px-3 py-2 font-medium">Livrées</th>
              <th className="text-right px-3 py-2 font-medium">CA</th>
            </tr>
          </thead>
          <tbody>
            {r.mois.map((m, i) => (
              <tr key={m.mois} className={`${i % 2 ? 'bg-gray-50' : 'bg-white'} ${m.commandes ? '' : 'text-slate-300'}`}>
                <td className="px-3 py-1.5">{m.nom}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{m.commandes}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{m.livrees}</td>
                <td className="px-3 py-1.5 text-right tabular-nums font-medium">{dh(m.ca)}</td>
              </tr>
            ))}
            <tr className="bg-emerald-50 font-semibold text-slate-700 border-t border-slate-200">
              <td className="px-3 py-2">Total</td>
              <td className="px-3 py-2 text-right tabular-nums">{r.total.commandes}</td>
              <td className="px-3 py-2 text-right tabular-nums">{r.total.livrees}</td>
              <td className="px-3 py-2 text-right tabular-nums">{dh(r.total.ca)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default memo(RapportAnnuel);
