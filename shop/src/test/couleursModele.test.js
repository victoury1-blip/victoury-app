import { describe, it, expect } from 'vitest';
import { memeModele, couleursMemeModele } from '../lib/couleursModele';

describe('couleurs du même modèle', () => {
  const bx = { slug: 'b', name: 'Ensemble Sport bourdeaux', color_name: 'Bordeaux', color_hex: '#700' };
  const noir = { slug: 'n', name: 'Ensemble Sport Noir', color_hex: '#000' };
  const gris = { slug: 'g', name: 'Ensemble Sport gris polaire', color_hex: '#ccc' };
  const hijab = { slug: 'h', name: 'Ensemble Hijab Sport Beige', color_hex: '#dcb' };
  const hijab2 = { slug: 'h2', name: 'Ensemble Hijab Sport Bleu ciel', color_hex: '#9cf' };
  const sansHex = { slug: 'x', name: 'Ensemble Sport Taupe' };
  it('même modèle malgré une couleur mal orthographiée', () => {
    expect(memeModele(bx, noir)).toBe(true);
    expect(memeModele(bx, gris)).toBe(true);
    expect(memeModele(bx, hijab)).toBe(false);
    expect(memeModele(hijab, hijab2)).toBe(true);
  });
  it('liste des pastilles', () => {
    expect(couleursMemeModele(bx, [bx, noir, gris, hijab, sansHex]).map(p => p.slug)).toEqual(['b', 'n', 'g']);
    expect(couleursMemeModele(hijab, [noir])).toEqual([]);
  });
});
