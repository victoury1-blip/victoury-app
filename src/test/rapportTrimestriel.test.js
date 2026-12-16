import { describe, it, expect } from 'vitest';
import { rapportTrimestriel, echeance, trimestreDe } from '../lib/rapportTrimestriel';

const o = (id, status, price, dateAdded, extra = {}) => ({ id, status, price, dateAdded, recipient: { delivery: 'Ozon Express', name: id, city: 'Rabat' }, ...extra });

describe('déclaration trimestrielle', () => {
  it('échéance = fin du mois qui suit le trimestre', () => {
    expect(echeance(2026, 1).toDateString()).toBe(new Date(2026, 3, 30).toDateString());
    expect(echeance(2026, 4).toDateString()).toBe(new Date(2027, 0, 31).toDateString());
    expect(trimestreDe(new Date(2026, 6, 1))).toBe(3);
  });

  it('sépare les commandes importées de Google Sheets', () => {
    const orders = [
      o('VI1', 'livre', 250, '15/10/2026'),
      { ...o('MIMA12', 'livre', 300, '16/10/2026'), trackingNumber: 'MIMA12', recipient: { importe: 'sheet', delivery: 'Ozon Express' } },
    ];
    const r = rapportTrimestriel({ orders, annee: 2026, trimestre: 4 });
    expect(r.sources.sheet).toMatchObject({ livrees: 1, ca: 300 });
    expect(r.sources.app).toMatchObject({ livrees: 1, ca: 250 });
  });

  it('CA encaissé, impôt 0,5 %, livreurs, frais, dépenses, plafond', () => {
    const orders = [
      o('A', 'livre', 250, '15/10/2026', { products: [{ name: 'Ensemble Sport Noir', qty: 1 }] }),
      o('B', 'change', 449, '20/11/2026'),
      o('C', 'refuse', 250, '01/12/2026'),
      o('D', 'nouveau', 250, '02/12/2026'),
      o('E', 'livre', 1000, '10/03/2026'),                 // T1 : cumul seulement
      o('F', 'livre', 250, '05/11/2026', { is_deleted: true }),
    ];
    const factures = [{ colis: [{ orderId: 'A', fraisLivraison: 35 }, { orderId: 'C', fraisLivraison: 10 }] }];
    const depenses = [{ date: '2026-11-03', amount: 500, category: 'facebook' }, { date: '2026-09-30', amount: 999, category: 'facebook' }];
    const r = rapportTrimestriel({ orders, annee: 2026, trimestre: 4, factures, depenses, coutUnitaire: () => 100 });
    expect(r.commandes).toBe(4);
    expect(r.livrees).toBe(2);
    expect(r.echecs).toBe(1);
    expect(r.ca).toBe(699);
    expect(r.impot).toBeCloseTo(3.5, 2);
    expect(r.depenses.fraisLivraison).toBe(45);
    expect(r.depenses.publicite).toBe(500);
    expect(r.depenses.achats).toBe(100); // B sans produit
    expect(r.caCumule).toBe(1699);
    expect(r.livreurs[0]).toMatchObject({ livreur: 'Ozon Express', livrees: 2, echecs: 1, frais: 45 });
    expect(r.encaissements.map(e => e.id)).toEqual(['A', 'B']);
    expect(r.sources.app.ca + r.sources.sheet.ca).toBe(699);
  });
});
