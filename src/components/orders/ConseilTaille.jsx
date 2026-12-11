import { useEffect, useState } from 'react';
import { suggererTaille, normaliserTaille } from '../../lib/guideTailles';
import { supabase } from '../../lib/supabase';

/* Poids + taille de la cliente → taille conseillée (même grille que le
   « Guide des tailles » de la boutique, réglée dans /store/theme). Un clic
   l'applique aux produits de la commande. Les mesures restent sur la
   commande (recipient.mesures) pour comprendre plus tard un échange. */

const CLE = 'victoury_grille_tailles';
let grilleMemoire = null;

function useGrille() {
  const [grille, setGrille] = useState(() => {
    if (grilleMemoire) return grilleMemoire;
    try { return JSON.parse(localStorage.getItem(CLE) || 'null'); } catch { return null; }
  });
  useEffect(() => {
    if (grilleMemoire) return;
    let req;
    try { req = supabase.from('shop_settings').select('value').eq('key', 'theme').maybeSingle(); } catch { return; }
    Promise.resolve(req)
      .then(({ data } = {}) => {
        const g = data?.value?.guideTailles?.grille;
        if (Array.isArray(g) && g.length) {
          grilleMemoire = g; setGrille(g);
          try { localStorage.setItem(CLE, JSON.stringify(g)); } catch { /* quota */ }
        }
      }, () => {});
  }, []);
  return grille || undefined;
}

/** Option de taille de la liste correspondant à la suggestion (2XL ↔ XXL…). */
export function optionPour(suggestion, options) {
  if (!suggestion) return null;
  return (options || []).find(o => normaliserTaille(o) === suggestion) || suggestion;
}

export default function ConseilTaille({ mesures, onMesures, onAppliquer, inputCls }) {
  const grille = useGrille();
  const poids = mesures?.poids ?? '';
  const hauteur = mesures?.hauteur ?? '';
  const sugg = poids ? suggererTaille(poids, hauteur, grille) : null;
  const maj = (k, v) => onMesures({ ...(mesures || {}), [k]: v });

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3">
      <p className="text-xs font-semibold text-sky-800 mb-2">📏 Taille conseillée (poids + taille de la cliente)</p>
      <div className="grid grid-cols-2 gap-2">
        <input type="number" inputMode="numeric" value={poids} onChange={e => maj('poids', e.target.value)}
          placeholder="Poids (kg)" className={inputCls} />
        <input type="number" inputMode="numeric" value={hauteur} onChange={e => maj('hauteur', e.target.value)}
          placeholder="Taille (cm)" className={inputCls} />
      </div>
      {poids && !sugg && <p className="mt-2 text-xs text-red-600">Poids invalide (kg)</p>}
      {sugg && (
        <div className="mt-2 flex items-center gap-2 flex-wrap">
          <span className="text-sm">Conseillée : <b className="text-lg text-sky-700">{sugg.taille}</b></span>
          {sugg.bord && <span className="text-[11px] text-gray-500">(ou la taille au-dessus si elle aime ample)</span>}
          <button type="button" onClick={() => onAppliquer(sugg.taille)}
            className="ml-auto px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700">
            Appliquer aux produits
          </button>
        </div>
      )}
    </div>
  );
}
