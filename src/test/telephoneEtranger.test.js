import { describe, it, expect } from 'vitest';
import { numeroEtranger, paysDuNumero, numeroWaMe, telephoneWhatsApp, noteAvecWhatsApp, formatInternational } from '../lib/telephoneWhatsApp';

describe('numéros WhatsApp de l\'étranger', () => {
  it('reconnaît le pays', () => {
    expect(paysDuNumero('+966 56 002 0779')).toMatchObject({ iso: 'SA', nom: 'Arabie saoudite' });
    expect(paysDuNumero('0033 6 12 34 56 78')).toMatchObject({ iso: 'FR' });
    expect(paysDuNumero('+34 612 345 678')).toMatchObject({ iso: 'ES' });
    expect(paysDuNumero('0612345678')).toMatchObject({ iso: 'MA' });
    expect(paysDuNumero('+212612345678')).toMatchObject({ iso: 'MA' });
    expect(paysDuNumero('12345')).toBeNull();
  });
  it('lien wa.me avec le bon indicatif', () => {
    expect(numeroWaMe('+966 56 002 0779')).toBe('966560020779');
    expect(numeroWaMe('0612345678')).toBe('212612345678');
    expect(numeroEtranger('0612345678')).toBe('');
  });
  it('le champ WhatsApp étranger passe avant le téléphone', () => {
    const o = { recipient: { phone: '0787012875', whatsapp: '+966 56 002 0779' } };
    expect(telephoneWhatsApp(o)).toBe('+966560020779');
    expect(numeroWaMe(telephoneWhatsApp(o))).toBe('966560020779');
  });
  it('note livraison avec le pays', () => {
    expect(formatInternational('+966560020779')).toBe('+966 560020779');
    expect(noteAvecWhatsApp('Appeler avant', '+966560020779')).toBe('Appeler avant\nNuméro WhatsApp : +966 560020779 (Arabie saoudite)');
  });
});
