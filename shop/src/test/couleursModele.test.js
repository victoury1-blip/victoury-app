import { describe, it, expect } from 'vitest';
import { nomModele, couleursMemeModele } from '../lib/couleursModele';

describe('couleurs du même modèle', () => {
  const noir = { slug: 'n', name: 'Ensemble Sport Noir', color_name: 'Noir', color_hex: '#000' };
  const rose = { slug: 'r', name: 'Ensemble Sport Rose', color_name: 'Rose', color_hex: '#f0c' };
  const hijab = { slug: 'h', name: 'Ensemble Hijab Sport Beige', color_name: 'Beige', color_hex: '#dcb' };
  const sansHex = { slug: 'x', name: 'Ensemble Sport Taupe', color_name: 'Taupe' };
  it('nom du modèle', () => {
    expect(nomModele(noir)).toBe('ensemble sport');
    expect(nomModele({ name: 'Robe', color_name: '' })).toBe('');
  });
  it('regroupe les couleurs du même modèle seulement', () => {
    expect(couleursMemeModele(noir, [noir, rose, hijab, sansHex]).map(p => p.slug)).toEqual(['n', 'r']);
    expect(couleursMemeModele(hijab, [noir, rose])).toEqual([]);
  });
});
