import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const X = { code: 40, st: 270, ville: 310, crbt: 440, frais: 480, total: 520 };
const items = [
  ...[['Code denvoi', X.code], ['Status', X.st], ['Ville', X.ville], ['Crbt', X.crbt], ['Frais', X.frais], ['Total', X.total]]
    .map(([str, x]) => ({ str, transform: [1, 0, 0, 1, x, 800] })),
  ...[['VI01882', X.code, 780], ['0644450146', X.code, 771], ['Livré', X.st, 780], ['Marrakech', X.ville, 780], ['450 DH', X.crbt, 780], ['35 DH', X.frais, 780], ['415 DH', X.total, 780],
      ['VI01907', X.code, 755], ['0621007477', X.code, 746], ['Refusé', X.st, 755], ['Rabat', X.ville, 755], ['0 DH', X.crbt, 755], ['10 DH', X.frais, 755], ['-10 DH', X.total, 755],
      ['VI07777', X.code, 730], ['0699999999', X.code, 721], ['Livré', X.st, 730], ['Fès', X.ville, 730], ['250 DH', X.crbt, 730], ['35 DH', X.frais, 730], ['215 DH', X.total, 730]]
    .map(([str, x, y]) => ({ str, transform: [1, 0, 0, 1, x, y] })),
];
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items }) }) }) }),
}));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'w.js' }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { getUser: async () => ({ data: { user: { email: 'a@b.c' } } }) } } }));
vi.mock('../components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock('../lib/orderHistory', () => ({ recordHistory: vi.fn() }));
const saved = [];
vi.mock('../data/factures', () => ({
  loadFactures: () => [], saveFactures: (l) => saved.push(l), nextRef: async () => 'FCT-T-0001',
  statusLabel: (s) => s, facturesParCommande: () => new Map(), aRefacturer: () => false,
}));
import ImportOzonModal from '../components/factures/ImportOzonModal';

describe('ImportOzonModal', () => {
  it('lit le PDF, retrouve les commandes, met les statuts et crée la facture', async () => {
    const orders = [
      { id: 'A', trackingNumber: 'VI01882', price: 449, status: 'expedier', recipient: { name: 'Sara', phone: '0644450146' } },
      { id: 'B', trackingNumber: 'VI09999', price: 250, status: 'expedier', recipient: { name: 'Nora', phone: '+212621007477', delivery: 'Ozon Express' } },
    ];
    let state = orders;
    const setOrders = vi.fn((fn) => { state = fn(state); });
    const onCreated = vi.fn();
    const { container } = render(<ImportOzonModal orders={orders} setOrders={setOrders} onClose={() => {}} onCreated={onCreated} />);
    fireEvent.change(container.querySelector('input[type=file]'), { target: { files: [new File(['x'], 'ozon.pdf')] } });
    await screen.findByText('Lignes Ozon');
    expect(screen.getByText(/Introuvable \(ni code/)).toBeTruthy();
    expect(screen.getByText(/Commande 449.00 DH, Ozon 450.00 DH/)).toBeTruthy();
    expect(screen.getByText(/Trouvée par téléphone/)).toBeTruthy();
    fireEvent.click(screen.getByText('Créer la facture (2 colis)'));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    const f = saved[0][0];
    expect(f).toMatchObject({ ref: 'FCT-T-0001', source: 'ozon_pdf', totalLivre: 450, totalFrais: 45, totalNet: 405 });
    expect(f.colis.map(c => [c.orderId, c.status, c.prix, c.fraisLivraison])).toEqual([['A', 'livre', 450, 35], ['B', 'refuse', 0, 10]]);
    expect(state.map(o => o.status)).toEqual(['livre', 'refuse']);
  });
});
