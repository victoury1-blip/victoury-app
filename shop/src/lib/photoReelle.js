/* « Photo réelle » : l'admin coche une photo de la fiche (prise en vrai, pas
 * le visuel studio). Rangée dans le texte alternatif sous une marque, pour ne
 * pas toucher au schéma de la base ; la marque est retirée à l'affichage. */
const MARQUE = '[reelle]';

export const estReelle = (alt) => String(alt || '').includes(MARQUE);

export const altPropre = (alt) => String(alt || '').replace(MARQUE, '').trim();

export const avecMarque = (alt, reelle) => {
  const propre = altPropre(alt);
  return reelle ? `${MARQUE} ${propre}`.trim() : propre;
};
