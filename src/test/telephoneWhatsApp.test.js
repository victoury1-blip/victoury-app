import { describe, it, expect } from 'vitest';
import { telephoneWhatsApp, numeroDansNote, numeroLocal, numeroWaMe } from '../lib/telephoneWhatsApp';

describe('numéro WhatsApp', () => {
  it('normalise', () => {
    expect(numeroLocal('+212 6 12 34 56 78')).toBe('0612345678');
    expect(numeroLocal('06-12-34-56-78')).toBe('0612345678');
    expect(numeroLocal('123')).toBe('');
    expect(numeroWaMe('0612345678')).toBe('212612345678');
  });
  it('priorité : champ WhatsApp, puis note, puis principal', () => {
    const base = { recipient: { phone: '0723925573' } };
    expect(telephoneWhatsApp(base)).toBe('0723925573');
    expect(telephoneWhatsApp({ ...base, note: 'Commande du site\nWhatsApp: 06 61 42 33 54' })).toBe('0661423354');
    expect(telephoneWhatsApp({ ...base, note: 'tel 0723925573' })).toBe('0723925573');
    expect(telephoneWhatsApp({ recipient: { phone: '0723925573', whatsapp: '0612345678' }, note: '0661423354' })).toBe('0612345678');
    expect(numeroDansNote('VICT01375 249 DH', '0600000000')).toBe('');
  });
});

import { noteAvecWhatsApp } from '../lib/telephoneWhatsApp';
describe('note livraison WhatsApp', () => {
  it('ajoute, remplace, retire', () => {
    expect(noteAvecWhatsApp('', '06 61 42 33 54')).toBe('Numéro WhatsApp : 0661423354');
    expect(noteAvecWhatsApp('Appeler avant\nNuméro WhatsApp : 0600000000', '0661423354')).toBe('Appeler avant\nNuméro WhatsApp : 0661423354');
    expect(noteAvecWhatsApp('Appeler avant', '')).toBe('Appeler avant');
  });
});
