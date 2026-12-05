import { describe, it, expect } from 'vitest';
import { estReelle, altPropre, avecMarque } from '../lib/photoReelle';

describe('photo réelle', () => {
  it('marque et démarque le texte alternatif', () => {
    const a = avecMarque('Ensemble bordeaux', true);
    expect(estReelle(a)).toBe(true);
    expect(altPropre(a)).toBe('Ensemble bordeaux');
    expect(avecMarque(a, false)).toBe('Ensemble bordeaux');
    expect(estReelle('Ensemble')).toBe(false);
    expect(estReelle(null)).toBe(false);
    expect(avecMarque('', true)).toBe('[reelle]');
  });
});
