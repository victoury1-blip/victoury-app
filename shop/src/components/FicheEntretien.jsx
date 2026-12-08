import React from 'react';

/* Fiche « Entretien » des ensembles de sport (tissu élastique, élasthanne) :
   symboles de lavage dessinés en SVG + explication, en arabe ou en français.
   Affichée dans l'accordéon de la fiche produit. */

const trait = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };
const Croix = () => <path d="M6 6 L42 42 M42 6 L6 42" {...trait} strokeWidth={2.5} />;

const ICONES = {
  // Bac de lavage + 1 point (30°)
  lavage: (
    <>
      <path d="M5 14 L10 40 H38 L43 14" {...trait} />
      <path d="M5 14 q4.75 -5 9.5 0 t9.5 0 t9.5 0 t9.5 0" {...trait} />
      <circle cx="24" cy="28" r="2.6" fill="currentColor" />
    </>
  ),
  javel: (<><path d="M24 7 L43 40 H5 Z" {...trait} /><Croix /></>),
  sechoir: (<><rect x="7" y="7" width="34" height="34" rx="2" {...trait} /><circle cx="24" cy="24" r="12" {...trait} /><Croix /></>),
  // Séchage à plat, à l'ombre
  ombre: (
    <>
      <rect x="7" y="7" width="34" height="34" rx="2" {...trait} />
      <path d="M14 24 H34" {...trait} />
      <path d="M7 15 L15 7" {...trait} />
    </>
  ),
  fer: (
    <>
      <path d="M8 36 H42 L40 20 Q39 14 32 14 H18 Q12 14 10 22 Z" {...trait} />
      <Croix />
    </>
  ),
  pressing: (<><circle cx="24" cy="24" r="16" {...trait} /><Croix /></>),
};

const LIGNES = [
  { icone: 'lavage', ar: 'الغسيل فـ 30° ومقلوب', fr: 'Lavage 30°, sur l’envers' },
  { icone: 'javel', ar: 'بلا جافيل', fr: 'Pas de javel' },
  { icone: 'sechoir', ar: 'بلا سيشوار ديال الماكينة', fr: 'Pas de sèche-linge' },
  { icone: 'ombre', ar: 'نشريه ممدود فالظل', fr: 'Séchage à plat, à l’ombre' },
  { icone: 'fer', ar: 'ما يتحملش', fr: 'Ne pas repasser' },
  { icone: 'pressing', ar: 'ما يمشيش للـ pressing', fr: 'Pas de nettoyage à sec' },
];

export default function FicheEntretien({ ar }) {
  return (
    <div className="whitespace-normal">
      <div className="grid grid-cols-3 gap-2">
        {LIGNES.map(l => (
          <div key={l.icone} className="flex flex-col items-center text-center gap-1.5 rounded-xl border border-gray-100 bg-gray-50/60 px-1.5 py-3">
            <svg viewBox="0 0 48 48" className="w-9 h-9 text-ink" aria-hidden="true">{ICONES[l.icone]}</svg>
            <span className="text-[11px] leading-snug text-gray-700">{ar ? l.ar : l.fr}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-gray-500">
        {ar
          ? '✨ الثوب مطاطي (élasthanne): السخونية والجافيل كيخسرو التمدد ديالو. بهاد الطريقة كيبقى بحال الجديد مدة طويلة.'
          : '✨ Tissu élastique (élasthanne) : la chaleur et la javel l’abîment. Ainsi entretenu, il garde sa tenue longtemps.'}
      </p>
    </div>
  );
}
