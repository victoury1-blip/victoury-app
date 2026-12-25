import { vi } from 'vitest';
vi.mock('../lib/supabase', () => ({ supabase: {} }));
vi.mock('../lib/cloudSettings', () => ({ cloudGet: vi.fn(), cloudSet: vi.fn() }));
import { describe, it, expect } from 'vitest';
import { facturesParCommande, aRefacturer, fraisDejaFactures } from '../data/factures';
describe('commande facturée annulée puis livrée', () => {
  const factures = [{ id: 'F1', ref: 'FAC-0012', statut: 'paye', colis: [{ orderId: 'VI01628', status: 'annule', fraisLivraison: 10 }, { orderId: 'VI2', status: 'livre', fraisLivraison: 30 }] }];
  const m = facturesParCommande(factures);
  it('retrouve le numéro de facture', () => {
    expect(m.get('VI01628')[0]).toMatchObject({ ref: 'FAC-0012', status: 'annule' });
  });
  it('à refacturer seulement si livrée et jamais facturée livrée', () => {
    expect(aRefacturer({ id: 'VI01628', status: 'livre' }, m.get('VI01628'))).toBe(true);
    expect(aRefacturer({ id: 'VI01628', status: 'annule' }, m.get('VI01628'))).toBe(false);
    expect(aRefacturer({ id: 'VI2', status: 'livre' }, m.get('VI2'))).toBe(false);
    expect(aRefacturer({ id: 'X', status: 'livre' }, undefined)).toBe(false);
  });
  it('frais déjà facturés', () => { expect(fraisDejaFactures(m.get('VI01628'))).toBe(10); });
});

import { ignorerRefacture } from '../data/factures';
describe('ignorer une refacturation', () => {
  it('une commande ignorée n’est plus à refacturer', () => {
    const e = [{ ref: 'FAC-1', status: 'annule' }];
    expect(aRefacturer({ id: 'VZ1', status: 'livre' }, e)).toBe(true);
    ignorerRefacture('VZ1');
    expect(aRefacturer({ id: 'VZ1', status: 'livre' }, e)).toBe(false);
  });
});

import { estRelance } from '../components/orders/BadgeRelance';
describe('onglet Relance', () => {
  it('nouvelle commande issue d’une relance de panier', () => {
    expect(estRelance({ status: 'nouveau', note: 'Commande du site — relance panier abandonné' })).toBe(true);
    expect(estRelance({ status: 'confirme', note: 'Commande du site — relance panier abandonné' })).toBe(false);
    expect(estRelance({ status: 'nouveau', note: 'Commande du site' })).toBe(false);
  });
});

import { estRetourPartiel, estColisRetour } from '../lib/colisRetours';
import { checkRetourScan } from '../lib/scanUtils';
describe('retour partiel', () => {
  const o = { id: 'VI9', trackingNumber: 'VI9', validated: true, status: 'livre', products: [{ name: 'Taupe', size: 'XXL' }, { name: 'Bordeaux', size: 'XXL', retour: true }] };
  it('apparaît dans les retours et passe au scan', () => {
    expect(estRetourPartiel(o)).toBe(true);
    expect(estColisRetour(o)).toBe(true);
    expect(checkRetourScan(o).ok).toBe(true);
    expect(estRetourPartiel({ ...o, products: [{ name: 'Taupe' }, { name: 'Bordeaux' }] })).toBe(false);
  });
});
