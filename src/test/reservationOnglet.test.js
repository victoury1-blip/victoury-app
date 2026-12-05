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
