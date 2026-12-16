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
  it('lit un numéro écrit avec des espaces (format Ozon actuel)', () => {
    const r = livreurDepuisHistorique([
      { COMMENT: 'Zone reception automatique KENITRA-REGIONS' },
      { COMMENT: 'Livreur: BADR BOUDDA | Livreur: BADR BOUDDA Téléphone: 06 60 04 65 47' },
    ]);
    expect(r).toEqual({ name: 'BADR BOUDDA', phone: '0660046547' });
  });
  it('lit le champ LIVREUR et un numéro +212', () => {
    const r = livreurDepuisHistorique([{ LIVREUR: 'Livreur : Sara', COMMENT: 'Tél : +212 6 12 34 56 78' }]);
    expect(r).toEqual({ name: 'Sara', phone: '0612345678' });
  });
  it('vide si aucun livreur', () => {
    expect(livreurDepuisHistorique([{ COMMENT: 'Nouveau colis' }])).toEqual({ name: '', phone: '' });
  });
});
