import { describe, it, expect } from 'vitest';
import { trouverProduitStock } from '../lib/matchProduitStock';

const stock = [
  { name: 'Ensemble Sport Rose Byby', prixAchat: 100 },
  { name: 'Ensemble Sport Bordeaux', prixAchat: 100 },
  { name: 'Ensemble Sport Noir', prixAchat: 95 },
  { name: 'Ensemble Sport Bleu Marine', prixAchat: 100 },
  { name: 'Ensemble Hijab Sport Noir', prixAchat: 120 },
];
const nom = (n) => trouverProduitStock(n, stock)?.name ?? null;

describe('trouverProduitStock', () => {
  it('ne mélange plus les couleurs (bug Bordeaux → Rose Byby)', () => {
    expect(nom('Ensemble Sport bourdeaux')).toBe('Ensemble Sport Bordeaux');
    expect(nom('Ensemble Sport Burgundy (XL)')).toBe('Ensemble Sport Bordeaux');
  });
  it('trouve la bonne couleur malgré taille et accents', () => {
    expect(nom('Ensemble Sport Noir (XL)')).toBe('Ensemble Sport Noir');
    expect(nom('ensemble sport rose baby')).toBe('Ensemble Sport Rose Byby');
    expect(nom('Ensemble Sport Bleu marin')).toBe('Ensemble Sport Bleu Marine');
  });
  it('distingue Hijab et non Hijab', () => {
    expect(nom('Ensemble Hijab Sport Noir (L)')).toBe('Ensemble Hijab Sport Noir');
    expect(nom('Ensemble Sport Noir')).toBe('Ensemble Sport Noir');
  });
  it('couleur absente du stock : non trouvé plutôt que faux', () => {
    expect(nom('Ensemble Sport Kaki')).toBeNull();
    expect(nom('Ensemble Sport')).toBeNull();
  });
  it('produit stock sans couleur reste associable', () => {
    expect(trouverProduitStock('Legging Noir', [{ name: 'Legging' }])?.name).toBe('Legging');
  });
});
