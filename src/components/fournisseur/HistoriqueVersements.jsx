import React, { useMemo, useState } from 'react';
import { ChevronDown, Wallet } from 'lucide-react';
import RecusVersement from './RecusVersement';
import AjoutRecu from './AjoutRecu';
import { tousLesVersements, totauxParMoyen } from '../../lib/versementsFournisseur';

const fmt = (n) => `${Math.round(n).toLocaleString('fr-FR')} DH`;

/* Historique de TOUS les versements (espèces, virement, chèque) avec leur
   date, leur bon et leurs reçus — le plus récent en haut. */
export default function HistoriqueVersements({ factures, methods, methodOf, onAjouterRecu, onSupprimerRecu }) {
  const [ouvert, setOuvert] = useState(false); // replié par défaut
  const [filtre, setFiltre] = useState('tous');
  const tous = useMemo(() => tousLesVersements(factures), [factures]);
  const totaux = useMemo(() => totauxParMoyen(tous), [tous]);
  const liste = filtre === 'tous' ? tous : tous.filter(v => (v.methode || 'especes') === filtre);

  return (
    <div className="bg-white border border-gray-200 rounded-xl shadow-sm mb-5">
      <button onClick={() => setOuvert(o => !o)} className="w-full flex items-center gap-2 px-4 py-3 text-left">
        <span className="p-1.5 rounded-lg bg-emerald-50"><Wallet size={15} className="text-emerald-600" /></span>
        <h2 className="font-bold text-gray-800 flex-1">Historique des versements <span className="text-gray-400 font-normal">({tous.length})</span></h2>
        <span className="text-sm font-semibold text-emerald-700 whitespace-nowrap">{fmt(totaux.total)}</span>
        <ChevronDown size={16} className={`text-gray-400 transition-transform ${ouvert ? 'rotate-180' : ''}`} />
      </button>

      {ouvert && (
        <div className="border-t border-gray-100 p-3 sm:p-4">
          <div className="flex flex-wrap gap-2 mb-3">
            {[{ value: 'tous', label: 'Tous', color: 'bg-gray-50 text-gray-700 border-gray-200' }, ...methods].map(m => (
              <button key={m.value} onClick={() => setFiltre(m.value)}
                className={`text-xs px-3 py-1.5 rounded-full border font-semibold transition ${filtre === m.value ? 'ring-2 ring-offset-1 ring-blue-300 ' : ''}${m.color}`}>
                {m.label} · {fmt(m.value === 'tous' ? totaux.total : (totaux[m.value] || 0))}
              </button>
            ))}
          </div>

          {liste.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">Aucun versement.</p>
          ) : (
            <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm divide-y divide-gray-100 max-h-[520px] overflow-y-auto">
              {liste.map((v, i) => {
                const m = methodOf(v.methode);
                return (
                  <div key={`${v.factureId}-${v.id || i}`} className={`px-3 py-2.5 ${i % 2 ? 'bg-gray-50' : 'bg-white'}`}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-gray-500 font-mono w-[84px] shrink-0">{v.date || '—'}</span>
                      <span className="text-sm font-bold text-gray-900 whitespace-nowrap">{fmt(parseFloat(v.montant) || 0)}</span>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap ${m.color}`}>{m.label}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600 font-semibold">{v.factureRef}</span>
                      <div className="ml-auto flex items-center gap-1.5">
                        <RecusVersement recus={v.recus || []} onSupprimer={onSupprimerRecu && (path => onSupprimerRecu(v.factureId, v.id, path))} />
                        {onAjouterRecu && <AjoutRecu factureId={v.factureId} onAjoute={rs => onAjouterRecu(v.factureId, v.id, rs)} />}
                      </div>
                    </div>
                    {v.note && <p className="mt-1.5 text-xs text-gray-600 whitespace-pre-wrap break-words" dir="auto">💬 {v.note}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
