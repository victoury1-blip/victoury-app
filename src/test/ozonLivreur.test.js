import { describe, it, expect, vi } from 'vitest';
vi.mock('../lib/cloudSettings', () => ({ cloudGet: vi.fn(), cloudSet: vi.fn() }));
import { livreurDepuisHistorique } from '../lib/ozonLivreur';

describe('livreur Ozon depuis l’historique', () => {
  it('lit nom et téléphone', () => {
    const r = livreurDepuisHistorique([
      { COMMENT: 'Colis reçu' },
      { COMMENT: 'Mise en distribution &lt;b&gt;Livreur : Ahmed Alaoui, Téléphone : 0612345678&lt;/b&gt;' },
    ]);
    expect(r).toEqual({ name: 'Ahmed Alaoui', phone: '0612345678' });
  });
  it('vide si aucun livreur', () => {
    expect(livreurDepuisHistorique([{ COMMENT: 'Nouveau colis' }])).toEqual({ name: '', phone: '' });
  });
});
