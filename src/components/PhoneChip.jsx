import { useState } from 'react';
import { normalizePhone } from '../lib/phoneUtils';
import ContactModal from './ContactModal';

const PHONE_COLOR_DEFAULTS = { livreBg: '#047857', livreText: '#ffffff', knownBg: '#fbbf24', knownText: '#111827' };

export function getPhoneColors() {
  try { return { ...PHONE_COLOR_DEFAULTS, ...JSON.parse(localStorage.getItem('phone_colors') || '{}') }; } catch { return PHONE_COLOR_DEFAULTS; }
}

/* La normalisation vit dans `lib/phoneUtils` : le rapprochement des numéros
   sert bien au-delà de ce composant. Réexportée ici pour les appels existants. */
export { normalizePhone };

/* `whatsapp` : numéro WhatsApp de la cliente s'il diffère (champ WhatsApp
   ou autre numéro dans la note) — le bouton WhatsApp ouvre celui-là. */
export default function PhoneChip({ phone, allOrders, whatsapp }) {
  const [open, setOpen] = useState(false);
  if (!phone) return null;
  const np = normalizePhone(phone);
  // Historique par commandes DISTINCTES (dédupliqué par id) : une même commande
  // (ou ses doublons de même id) ne doit pas se compter comme « client connu ».
  const seen = new Set();
  const history = (allOrders || []).filter(o => {
    if (normalizePhone(o.recipient?.phone) !== np) return false;
    if (seen.has(o.id)) return false;
    seen.add(o.id);
    return true;
  });
  const hasLivre = history.some(o => o.status === 'livre');
  const isKnown = history.length > 1;
  const pc = getPhoneColors();
  const style = !isKnown ? {} : hasLivre ? { backgroundColor: pc.livreBg, color: pc.livreText } : { backgroundColor: pc.knownBg, color: pc.knownText };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`mt-1 text-sm font-bold hover:underline active:opacity-70 ${isKnown ? 'px-2 py-0.5 rounded' : 'text-gray-900'}`}
        style={style}
      >
        {np}
      </button>
      {open && <ContactModal phone={np} whatsapp={whatsapp} onClose={() => setOpen(false)} />}
    </>
  );
}
