import { describe, it, expect } from 'vitest';
import { vueGlobale, cleVille, estSortie, cleProduit } from '../lib/vueGlobale';

describe('vue globale', () => {
  it('regroupe les orthographes de Casablanca', () => {
    expect(cleVille('Casablanca')).toBe('casablanca');
    expect(cleVille('cassablanca')).toBe('casablanca');
    expect(cleVille(' casa ')).toBe('casablanca');
    expect(cleVille('Marrakech')).toBe('marrakech');
  });
  it('compte sorties, livrées, échecs, villes et produits', () => {
    const orders = [
      { status: 'livre', validated: true, dateAdded: '01/12/2026', recipient: { city: 'casablanca' }, products: [{ name: 'Ensemble Sport Noir', qty: 2 }] },
      { status: 'livre', validated: true, dateAdded: '01/12/2026', recipient: { city: 'Cassablanca' }, product: { name: 'Ensemble Sport Rose' } },
      { status: 'refuse', validated: true, dateAdded: '02/12/2026', recipient: { city: 'Fes' } },
      { status: 'expedier', dateAdded: '02/12/2026', recipient: { city: 'Fes' } },
      { status: 'nouveau', dateAdded: '02/12/2026' },
      { status: 'annule', dateAdded: '02/12/2026' },
    ];
    const v = vueGlobale(orders);
    expect(v.sorties).toBe(4);
    expect(v.livrees).toBe(2);
    expect(v.echecs).toBe(1);
    expect(v.tauxSucces).toBe(50);
    expect(v.jours.map(j => j.jour)).toEqual(['2026-12-01', '2026-12-02']);
    expect(v.topVilles[0]).toEqual({ nom: 'Casablanca', nb: 2, pct: 100 });
    expect(v.topProduits[0]).toMatchObject({ nom: 'Ensemble Sport Noir', nb: 2 });
    expect(estSortie({ status: 'annule' })).toBe(false);
    expect(estSortie({ status: 'livre', validated: true, recipient: { importe: 'sheet' } })).toBe(false);
    expect(estSortie({ id: 'MIMA1812', status: 'livre', validated: true, trackingNumber: 'X' })).toBe(false);
    expect(estSortie({ id: 'VI01388', trackingNumber: 'VI01388', status: 'livre', validated: true })).toBe(true);
  });
});

describe('produits regroupés', () => {
  it('Sporte / Sport, casse et espaces', () => {
    expect(cleProduit('Ensemble Sporte Noir')).toBe(cleProduit('ensemble sport  noir'));
    const v = vueGlobale([
      { status: 'livre', validated: true, products: [{ name: 'Ensemble Sport Noir', qty: 1 }] },
      { status: 'livre', validated: true, products: [{ name: 'Ensemble Sport Noir', qty: 1 }] },
      { status: 'livre', validated: true, products: [{ name: 'Ensemble Sporte Noir', qty: 1 }] },
    ]);
    expect(v.topProduits).toEqual([{ nom: 'Ensemble Sport Noir', nb: 3, pct: 100 }]);
  });
});
