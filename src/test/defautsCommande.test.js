import { describe, it, expect } from 'vitest';
import { prixParDefaut, livreurParDefaut } from '../lib/defautsCommande';

describe('défauts nouvelle commande', () => {
  it('prix 250 / 450', () => {
    expect(prixParDefaut(1)).toBe(250);
    expect(prixParDefaut(2)).toBe(450);
    expect(prixParDefaut(0)).toBeNull();
    expect(prixParDefaut(3)).toBeNull();
  });
  it('livreur Ozon', () => {
    expect(livreurParDefaut([{ nom: 'Chic' }, { nom: 'Ozon Express' }])).toBe('Ozon Express');
    expect(livreurParDefaut([{ nom: 'Ozon Express', statut: false }])).toBe('');
    expect(livreurParDefaut([])).toBe('');
  });
});
