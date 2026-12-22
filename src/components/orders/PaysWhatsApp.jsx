import React from 'react';
import { paysDuNumero, formatInternational } from '../../lib/telephoneWhatsApp';

/* Sous le champ WhatsApp : le pays reconnu (drapeau + nom). Un numéro de
   l'étranger est gardé avec son indicatif, et c'est lui qu'ouvre WhatsApp. */
export default function PaysWhatsApp({ numero }) {
  const brut = String(numero || '').trim();
  if (!brut) return null;
  const p = paysDuNumero(brut);
  if (!p) {
    return (
      <p className="text-[11px] text-red-500 mt-1">
        Numéro non reconnu — pour l'étranger, commencez par + et l'indicatif (ex. +966…)
      </p>
    );
  }
  return (
    <p className="text-[11px] text-green-700 mt-1 flex items-center gap-1">
      <span className="text-sm leading-none">{p.drapeau}</span>
      <b>{p.nom}</b>
      {p.iso !== 'MA' && <span className="text-gray-500">· WhatsApp {formatInternational(brut)}</span>}
    </p>
  );
}
