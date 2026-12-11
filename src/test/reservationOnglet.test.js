import { describe, it, expect } from 'vitest';
import { reservationEnAttente, avecConfirmationCliente, confirmeeAvecCliente, arrivageTexte, dateArrivage } from '../lib/reservation';

describe('onglet Réservé', () => {
  it('confirmée avec la cliente mais toujours réservée', () => {
    const o = { status: 'nouveau', note: '⏳ RÉSERVATION', recipient: { name: 'A' } };
    expect(reservationEnAttente(o)).toBe(true);
    const c = avecConfirmationCliente(o, true);
    expect(confirmeeAvecCliente(c)).toBe(true);
    expect(reservationEnAttente(c)).toBe(true);
    expect(reservationEnAttente({ ...c, status: 'confirme' })).toBe(false);
  });
  it('date d’arrivage', () => {
    expect(arrivageTexte('2026-12-08')).toBe('mar. 08/12');
    expect(dateArrivage({ recipient: { reservation: { date: '2026-12-08' } } })).toBe('2026-12-08');
    expect(arrivageTexte('')).toBe('');
  });
});

import { dansOngletReserve, statutReserve } from '../lib/reservation';
describe('statut personnalisé Réservé', () => {
  it('reconnaît la valeur ou le libellé', () => {
    expect(statutReserve('reserve')).toBe(true);
    expect(statutReserve('custom_123', [{ value: 'custom_123', label: 'Réservé' }])).toBe(true);
    expect(statutReserve('confirme', [{ value: 'confirme', label: 'Confirmé' }])).toBe(false);
    expect(dansOngletReserve({ status: 'custom_123' }, [{ value: 'custom_123', label: 'Réservé' }])).toBe(true);
    expect(dansOngletReserve({ status: 'nouveau', note: '' })).toBe(false);
  });
});

import { statutCorrespond } from '../lib/reservation';
describe('onglet En attente stock', () => {
  it('reconnaît le statut créé dans États', () => {
    const M = 'attente.{0,4}stock|att_stock';
    expect(statutCorrespond('custom_9', [{ value: 'custom_9', label: 'En attente stock' }], M)).toBe(true);
    expect(statutCorrespond('en_attente_stock', [], M)).toBe(true);
    expect(statutCorrespond('att_ramassage', [{ value: 'att_ramassage', label: 'En Attente Ramassage' }], M)).toBe(false);
  });
});
