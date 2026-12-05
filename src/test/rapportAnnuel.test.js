import { describe, it, expect } from 'vitest';
import { rapportAnnuel, anneesDisponibles } from '../lib/rapportAnnuel';

describe('rapport annuel', () => {
  const orders = [
    { createdAt: '2026-01-10T10:00:00', status: 'livre', price: '250' },
    { createdAt: '2026-01-20T10:00:00', status: 'refuse', price: '250' },
    { dateAdded: '05/03/2026', status: 'change', price: '30' },
    { createdAt: '2026-03-02T10:00:00', status: 'livre', price: '199', is_deleted: true },
    { createdAt: '2025-12-31T10:00:00', status: 'livre', price: '500' },
  ];
  it('compte le CA livré par mois de l’année choisie', () => {
    const r = rapportAnnuel(orders, 2026);
    expect(r.mois[0]).toMatchObject({ commandes: 2, livrees: 1, ca: 250 });
    expect(r.mois[2]).toMatchObject({ commandes: 1, livrees: 1, ca: 30 });
    expect(r.total).toEqual({ commandes: 3, livrees: 2, ca: 280 });
  });
  it('liste les années', () => {
    expect(anneesDisponibles(orders)).toContain(2025);
    expect(anneesDisponibles(orders)).toContain(2026);
  });
});
