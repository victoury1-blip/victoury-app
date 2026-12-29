import { describe, it, expect } from 'vitest';
import { vi } from 'vitest';
vi.mock('../lib/supabase', () => ({ supabase: {} }));
vi.mock('../lib/cloudSettings', () => ({ cloudGet: vi.fn(), cloudSet: vi.fn() }));
import { commandesDuLivreur, aRamasser } from '../lib/espaceLivreur';

describe('espace livreur', () => {
  const orders = [
    { id: '1', status: 'att_ramassage', recipient: { delivery: 'YOUNES' } },
    { id: '2', status: 'att_ramassage', recipient: { delivery: 'KARIM' } },
    { id: '3', status: 'livre', recipient: { delivery: ' Younès ' } },
    { id: '4', status: 'att_ramassage', recipient: { delivery: 'Ozon Express' } },
  ];
  it('ne garde que les commandes du livreur', () => {
    expect(commandesDuLivreur(orders, 'Younes').map(o => o.id)).toEqual(['1', '3']);
    expect(aRamasser(orders, 'Younes').map(o => o.id)).toEqual(['1']);
    expect(commandesDuLivreur(orders, '')).toEqual([]);
  });
});

import { estFacturable } from '../data/factures';
describe('facture livreur', () => {
  it("n'inclut pas une commande annulée avant expédition", () => {
    expect(estFacturable({ status: 'annule', trackingNumber: 'VI01900' })).toBe(false);
    expect(estFacturable({ status: 'annule', trackingNumber: 'VI01900', validated: true })).toBe(true);
    expect(estFacturable({ status: 'livre', trackingNumber: 'VI01899' })).toBe(true);
  });
});

import { messageLivreur } from '../lib/espaceLivreur';
describe('message WhatsApp livreur', () => {
  it('reprend nom, articles et prix', () => {
    const m = messageLivreur({ price: 450, recipient: { name: 'Hind' }, products: [{ name: 'Ensemble Sport Noir', size: 'XL' }, { name: 'Ensemble Sport Marron', size: 'XL' }] });
    expect(m).toContain('سلام Hind');
    expect(m).toContain('Ensemble Sport Noir (XL)');
    expect(m).toContain('و 🛍️ Ensemble Sport Marron (XL)');
    expect(m).toContain('450 درهم');
  });
});

import { livreurDepuisHistorique } from '../lib/ozonLivreur';
describe('téléphone livreur Ozon', () => {
  it('lit le numéro même avec &nbsp;, espaces insécables ou balises échappées', () => {
    for (const c of [
      'Livreur: Mohamed benzakaria | Livreur: Mohamed benzakaria Téléphone: +212&nbsp;694-248425',
      'Livreur: Mohamed benzakaria Téléphone: +212\u00a0694\u2011248425',
      'Livreur: Mohamed benzakaria &amp;lt;b&amp;gt;Téléphone&amp;lt;/b&amp;gt;: +212 694-248425',
    ]) {
      const r = livreurDepuisHistorique([{ COMMENT: c }]);
      expect(r.phone).toBe('0694248425');
      expect(r.name).toBe('Mohamed benzakaria');
    }
  });
});
