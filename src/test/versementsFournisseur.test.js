import { describe, it, expect } from 'vitest';
import { tousLesVersements, totauxParMoyen } from '../lib/versementsFournisseur';
describe('historique des versements fournisseur', () => {
  it('tous les bons, du plus récent au plus ancien, avec totaux par moyen', () => {
    const f = [
      { id: 'A', ref: 'FRS-0001', paiements: [{ id: 'p1', date: '05/11/2026', montant: '1000', methode: 'especes' }, { id: 'p2', date: '20/11/2026', montant: 500, methode: 'virement' }] },
      { id: 'B', ref: 'FRS-0002', paiements: [{ id: 'p3', date: '12/11/2026', montant: 300, methode: 'virement' }] },
    ];
    const v = tousLesVersements(f);
    expect(v.map(x => x.id)).toEqual(['p2', 'p3', 'p1']);
    expect(v[1].factureRef).toBe('FRS-0002');
    expect(totauxParMoyen(v)).toEqual({ total: 1800, especes: 1000, virement: 800 });
  });
});
