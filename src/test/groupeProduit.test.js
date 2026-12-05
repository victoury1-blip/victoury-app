import { describe, it, expect } from 'vitest';
import { groupeProduit, libelleGroupe } from '../lib/groupeProduit';

describe('groupe produit (coût d’achat)', () => {
  it('regroupe les couleurs d’un même modèle', () => {
    expect(groupeProduit('Ensemble Sport Noir')).toBe('ensemble sport');
    expect(groupeProduit('Ensemble Sporte Marron')).toBe('ensemble sport');
    expect(groupeProduit('Ensemble Sporte Gris foncé')).toBe('ensemble sport');
    expect(groupeProduit('Ensemble Hijab Sport gris')).toBe('ensemble hijab sport');
    expect(groupeProduit('Ensemble Hijab Vert sauge')).toBe('ensemble hijab sport');
    expect(libelleGroupe('ensemble hijab sport')).toBe('Ensemble Hijab Sport');
  });
});

import { groupeProduit as g2 } from '../lib/groupeProduit';
describe('groupes ensemble sport', () => {
  it('rattache les variantes de couleur au groupe Ensemble Sport', () => {
    expect(g2('Ensemble Sport bleu roi')).toBe('ensemble sport');
    expect(g2('Ensemble Sport Move')).toBe('ensemble sport');
    expect(g2('Ensemble Hijab Sport Vert sauge')).toBe('ensemble hijab sport');
  });
});
