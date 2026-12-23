import React from 'react';
import { Flashlight, FlashlightOff } from 'lucide-react';

/* Bouton flash posé sur la vidéo du scanner (absent si la caméra n'a pas de lampe). */
export default function BoutonFlash({ scanner }) {
  if (!scanner?.flashDispo) return null;
  const on = scanner.flashAllume;
  return (
    <button type="button" onClick={scanner.basculerFlash} aria-label={on ? 'Éteindre le flash' : 'Allumer le flash'}
      className={`absolute bottom-8 right-3 z-10 w-11 h-11 rounded-full flex items-center justify-center shadow-lg transition ${on ? 'bg-yellow-400 text-gray-900' : 'bg-black/60 text-white'}`}>
      {on ? <Flashlight size={20} /> : <FlashlightOff size={20} />}
    </button>
  );
}
