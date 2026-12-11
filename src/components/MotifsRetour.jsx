import { memo, useMemo } from 'react';
import { statsMotifs } from '../lib/motifsRetour';

/* Statistiques : pourquoi les colis reviennent (motif noté sur la commande),
   et quels produits / tailles posent problème. */
function MotifsRetour({ orders }) {
  const s = useMemo(() => statsMotifs(orders), [orders]);
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5">
      <h2 className="text-base font-semibold text-slate-700">Motifs de retour / échange</h2>
      <p className="text-xs text-slate-400 mt-0.5">
        Noté dans la commande (crayon ✏️ → « Motif ») quand elle est refusée, retournée ou échangée.
      </p>
      {s.total === 0 ? (
        <p className="py-6 text-center text-sm text-slate-300">Aucun motif noté pour l’instant</p>
      ) : (
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            {s.motifs.map(m => (
              <div key={m.id}>
                <div className="flex justify-between text-sm"><span className="text-slate-700">{m.label}</span><span className="text-slate-500 tabular-nums">{m.nb} · {m.pct}%</span></div>
                <div className="h-1.5 bg-slate-100 rounded-full mt-1"><div className="h-full rounded-full bg-rose-300" style={{ width: `${m.pct}%` }} /></div>
              </div>
            ))}
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 mb-2">Problèmes de taille par produit</p>
            {s.tailles.length === 0
              ? <p className="text-sm text-slate-300">—</p>
              : (
                <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                  {s.tailles.map((t, i) => (
                    <div key={t.cle} className={`flex justify-between px-3 py-1.5 text-sm ${i % 2 ? 'bg-gray-50' : 'bg-white'}`}>
                      <span className="text-slate-700 truncate">{t.cle}</span><b className="text-slate-600">{t.nb}</b>
                    </div>
                  ))}
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
export default memo(MotifsRetour);
