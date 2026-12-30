import { useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { aCompleter, noteAvecHistorique, telNu } from '../lib/noteHistoriqueOzon';

const PAUSE = 3500; // l'API Ozon limite à 20 vérifications / minute

/** Remplit, une par une, la note « Livré · Retourné » des commandes confirmées. */
export default function useNoteHistoriqueOzon(orders, setOrders, actif = true) {
  const essayes = useRef(new Set());
  const enCours = useRef(false);
  const ordersRef = useRef(orders);
  const actifRef = useRef(actif);
  ordersRef.current = orders;
  actifRef.current = actif;

  useEffect(() => () => { actifRef.current = false; }, []);

  useEffect(() => {
    if (!actif || enCours.current) return;
    const suivante = () => (ordersRef.current || []).find(o => aCompleter(o) && !essayes.current.has(o.id));
    if (!suivante()) return;
    enCours.current = true;
    (async () => {
      let o;
      while (actifRef.current && (o = suivante())) {
        essayes.current.add(o.id);
        try {
          const { data: sess } = await supabase.auth.getSession();
          const token = sess?.session?.access_token;
          const r = await fetch(`/api/ozone-check?phone=${encodeURIComponent(telNu(o.recipient.phone))}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          const d = await r.json().catch(() => ({}));
          if (r.status === 429) { essayes.current.delete(o.id); break; } // on reprendra plus tard
          if (r.ok && !d.error) {
            const actuelle = ordersRef.current.find(x => x.id === o.id);
            if (actuelle && aCompleter(actuelle)) {
              const note = noteAvecHistorique(actuelle.note, d.exists ? d.delivered : 0, d.exists ? d.returned : 0);
              const { error } = await supabase.from('orders').update({ note }).eq('id', o.id);
              if (!error) setOrders(prev => prev.map(x => x.id === o.id ? { ...x, note } : x));
            }
          }
        } catch { /* réseau : on réessaiera au prochain chargement */ }
        await new Promise(res => setTimeout(res, PAUSE));
      }
      enCours.current = false;
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, actif]);
}
