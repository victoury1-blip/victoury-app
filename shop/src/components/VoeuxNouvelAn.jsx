import React, { useEffect, useState } from 'react';
import { useLang } from '../lib/i18n';

/* Message « Bonne année » : affiché pendant les 7 premiers jours de janvier,
   une seule fois par visiteur. Il disparaît au premier clic n'importe où. */
export function voeuxActifs(d = new Date()) {
  return d.getMonth() === 0 && d.getDate() <= 7;
}

export default function VoeuxNouvelAn() {
  const { lang } = useLang();
  const annee = new Date().getFullYear();
  const cle = `victoury_voeux_${annee}`;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!voeuxActifs() || window.location.pathname.startsWith('/store')) return;
    try { if (localStorage.getItem(cle)) return; } catch { /* */ }
    const t = setTimeout(() => setVisible(true), 1200);
    return () => clearTimeout(t);
  }, [cle]);

  useEffect(() => {
    if (!visible) return;
    const fermer = () => {
      setVisible(false);
      try { localStorage.setItem(cle, '1'); } catch { /* */ }
    };
    // Un temps de lecture avant que le clic ferme, puis n'importe quel clic / toucher / défilement.
    const t = setTimeout(() => {
      document.addEventListener('pointerdown', fermer, { once: true });
      window.addEventListener('scroll', fermer, { once: true, passive: true });
    }, 400);
    const auto = setTimeout(fermer, 15000);
    return () => { clearTimeout(t); clearTimeout(auto); document.removeEventListener('pointerdown', fermer); window.removeEventListener('scroll', fermer); };
  }, [visible, cle]);

  if (!visible) return null;
  const ar = lang === 'ar';
  return (
    <div dir={ar ? 'rtl' : 'ltr'} role="status"
      className="fixed z-[60] top-24 start-3 max-w-[270px] animate-voeux pointer-events-none">
      <div className="relative overflow-hidden rounded-2xl bg-black text-white shadow-2xl px-4 py-3.5 border border-amber-300/40">
        <div className="absolute -top-6 -end-6 w-20 h-20 rounded-full bg-amber-400/20 blur-xl" />
        <p className="text-2xl leading-none mb-1.5">🎉✨</p>
        <p className="font-bold text-base leading-snug text-amber-200">
          {ar ? `سنة سعيدة ${annee}!` : `Bonne année ${annee} !`}
        </p>
        <p className="text-[13px] leading-relaxed text-white/85 mt-1">
          {ar
            ? 'شكراً على ثقتكم ❤️ كنتمناو ليكم عام مليء بالصحة والفرحة، مع VICTOURY.'
            : 'Merci pour votre confiance ❤️ Toute l’équipe VICTOURY vous souhaite une année pleine de santé et de joie.'}
        </p>
      </div>
    </div>
  );
}
