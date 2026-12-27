import { describe, it, expect } from 'vitest';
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
