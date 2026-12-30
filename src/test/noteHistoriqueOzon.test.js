import { describe, it, expect } from 'vitest';
import { aCompleter, noteAvecHistorique, telNu, RE_NOTE_HISTO } from '../lib/noteHistoriqueOzon';

describe('note Livré · Retourné', () => {
  const o = { status: 'confirme', note: 'msg sur whtssap', recipient: { phone: '0701510279' } };
  it('à compléter si confirmé sans historique', () => expect(aCompleter(o)).toBe(true));
  it('pas deux fois', () => expect(aCompleter({ ...o, note: 'x\nLivré : 3 · Retourné : 0' })).toBe(false));
  it('reconnaît la saisie à la main', () => expect(RE_NOTE_HISTO.test('livre: 2 - retourne: 1')).toBe(true));
  it('aussi À confirmer', () => expect(aCompleter({ ...o, status: 'nouveau' })).toBe(true));
  it('pas les colis expédiés', () => expect(aCompleter({ ...o, status: 'expedier' })).toBe(false));
  it('ajoute une ligne', () => expect(noteAvecHistorique('XXL', 3, 0)).toBe('XXL\nLivré : 3 · Retourné : 0'));
  it('note vide', () => expect(noteAvecHistorique('', 0, 0)).toBe('Livré : 0 · Retourné : 0'));
  it('numéro +212', () => expect(telNu('+212 701-510279')).toBe('0701510279'));
});
