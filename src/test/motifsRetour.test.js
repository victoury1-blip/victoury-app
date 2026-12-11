import { describe, it, expect } from 'vitest';
import { statsMotifs } from '../lib/motifsRetour';

describe('motifs de retour', () => {
  it('compte les motifs et détaille les tailles', () => {
    const s = statsMotifs([
      { recipient: { motif: 'taille_petite' }, products: [{ name: 'Ensemble Sport Noir', size: 'L' }] },
      { recipient: { motif: 'taille_petite' }, products: [{ name: 'Ensemble Sport Noir', size: 'L' }] },
      { recipient: { motif: 'avis' } },
      { recipient: {} },
    ]);
    expect(s.total).toBe(3);
    expect(s.motifs[0]).toMatchObject({ id: 'taille_petite', nb: 2, pct: 67 });
    expect(s.tailles[0]).toEqual({ cle: 'Ensemble Sport Noir · L · Taille trop petite', nb: 2 });
  });
});
