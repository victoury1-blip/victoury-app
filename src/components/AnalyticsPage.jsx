import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { ShoppingCart, DollarSign, TrendingUp, TrendingDown, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import MoroccoMap from './MoroccoMap';
import RapportAnnuel from './RapportAnnuel';
import RapportTrimestriel from './RapportTrimestriel';
import MotifsRetour from './MotifsRetour';

const STATUS_COLORS = {
  livre: '#22c55e',
  refuse: '#ef4444',
  annule: '#6b7280',
  nouveau: '#3b82f6',
  en_suivi: '#f59e0b',
  reporter: '#8b5cf6',
};

function parseDate(dateAdded) {
  if (!dateAdded) return null;
  const s = String(dateAdded).trim();
  // Format FR : jj/mm/aaaa
  let m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  // Format ISO (issu des imports Google Sheets) : aaaa-mm-jj
  m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const t = Date.parse(s);
  return isNaN(t) ? null : new Date(t);
}

/** Date de référence = date d'entrée dans le système (createdAt),
 *  avec repli sur la date métier (dateAdded) pour les vieilles commandes
 *  sans createdAt. Cohérent avec le Tableau de bord. */
function orderRefDate(o) {
  if (o?.createdAt) {
    const d = new Date(o.createdAt);
    if (!isNaN(d.getTime())) return d;
  }
  return parseDate(o?.dateAdded);
}

const DOUX = {
  'bg-blue-500': 'bg-sky-50 text-sky-600',
  'bg-emerald-500': 'bg-emerald-50 text-emerald-600',
  'bg-green-500': 'bg-teal-50 text-teal-600',
  'bg-red-500': 'bg-rose-50 text-rose-500',
};
function KpiCard({ icon: Icon, value, label, color }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-3.5 sm:p-5 flex items-center gap-3 min-w-0">
      <div className={`p-2.5 rounded-xl shrink-0 ${DOUX[color] || 'bg-slate-50 text-slate-500'}`}>
        <Icon size={20} />
      </div>
      <div className="min-w-0">
        <div className="text-lg sm:text-2xl font-bold text-slate-700 leading-tight break-words">{value}</div>
        <div className="text-xs sm:text-sm text-slate-400 leading-snug">{label}</div>
      </div>
    </div>
  );
}

/* Ligne de classement lisible sur téléphone : nom, nombre, petite barre de
   part, et taux de livraison en pastille douce. */
function LigneClassement({ nom, total, max, livre, taux }) {
  const couleurTaux = taux == null ? 'bg-slate-100 text-slate-400'
    : taux >= 75 ? 'bg-emerald-50 text-emerald-600'
    : taux >= 55 ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-500';
  return (
    <div className="py-2.5">
      <div className="flex items-center gap-2">
        <span className="flex-1 min-w-0 truncate text-sm font-medium text-slate-700">{nom}</span>
        <span className="text-sm font-semibold text-slate-600 tabular-nums">{total}</span>
        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full w-14 text-center ${couleurTaux}`}>
          {taux == null ? '—' : `${taux}%`}
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div className="h-full bg-sky-300 rounded-full" style={{ width: `${max ? Math.max(4, (total / max) * 100) : 0}%` }} />
        </div>
        <span className="text-[11px] text-slate-400 w-[4.5rem] text-right">{livre} livrée{livre > 1 ? 's' : ''}</span>
      </div>
    </div>
  );
}

function CarteClassement({ titre, sousTitre, lignes, cle }) {
  const max = Math.max(...lignes.map(l => l.total), 0);
  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5">
      <h2 className="text-base font-semibold text-slate-700">{titre}</h2>
      {sousTitre && <p className="text-xs text-slate-400 mt-0.5">{sousTitre}</p>}
      <div className="flex items-center gap-2 mt-3 pb-1 border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-400">
        <span className="flex-1">{cle}</span><span>Cmd</span><span className="w-14 text-center">Taux</span>
      </div>
      <div className="divide-y divide-slate-50">
        {lignes.map(l => <LigneClassement key={l.nom} max={max} {...l} />)}
      </div>
    </div>
  );
}

export default function AnalyticsPage({ orders = [] }) {
  const [period, setPeriod] = useState(30);
  // Filtre produit (ex. « hijab ») : toutes les stats ne portent plus que sur
  // les commandes contenant ce produit — pour cibler une pub par ville.
  const [produitFiltre, setProduitFiltre] = useState('');

  const cutoff = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - period + 1);
    return d;
  }, [period]);

  const filtered = useMemo(() => {
    const q = produitFiltre.trim().toLowerCase();
    const contient = (o) => {
      if (!q) return true;
      const noms = [...(o.products || []).map(p => p?.name), o.product?.name].filter(Boolean).join(' ').toLowerCase();
      return noms.includes(q);
    };
    return orders.filter(o => { const d = orderRefDate(o); return d && d >= cutoff && contient(o); });
  }, [orders, cutoff, produitFiltre]);

  /* Par source (Instagram, Facebook, TikTok… — notée par le site sur la
     commande) : d'où viennent les commandes, et lesquelles sont livrées. */
  const sourcesDetail = useMemo(() => {
    const map = new Map();
    for (const o of filtered) {
      const src = o.recipient?.source || (String(o.id || '').startsWith('VS-') ? 'Site (inconnue)' : 'Manuel / WhatsApp');
      const r = map.get(src) || { source: src, total: 0, livre: 0, perdu: 0 };
      r.total++;
      if (o.status === 'livre') r.livre++;
      if (['refuse', 'annule', 'pas_rep_lv', 'injoignable'].includes(o.status)) r.perdu++;
      map.set(src, r);
    }
    return [...map.values()]
      .map(r => ({ ...r, taux: r.livre + r.perdu ? Math.round((r.livre / (r.livre + r.perdu)) * 100) : null }))
      .sort((a, b) => b.total - a.total);
  }, [filtered]);

  /* Par ville : commandes, livrées, refusées/annulées et taux de livraison —
     une ville qui commande beaucoup mais refuse beaucoup coûte plus qu'elle
     ne rapporte en publicité. */
  const villesDetail = useMemo(() => {
    const map = new Map();
    for (const o of filtered) {
      const v = String(o.recipient?.city || '').trim();
      if (!v) continue;
      const cle = v.toLowerCase();
      const r = map.get(cle) || { ville: v, total: 0, livre: 0, perdu: 0 };
      r.total++;
      if (o.status === 'livre') r.livre++;
      if (['refuse', 'annule', 'pas_rep_lv', 'injoignable'].includes(o.status)) r.perdu++;
      map.set(cle, r);
    }
    return [...map.values()]
      .map(r => ({ ...r, taux: r.livre + r.perdu ? Math.round((r.livre / (r.livre + r.perdu)) * 100) : null }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 20);
  }, [filtered]);

  const kpis = useMemo(() => {
    const total = filtered.length;
    // Chiffre d'affaires = seulement l'encaissé (livré / échangé), pas les
    // commandes annulées, refusées ou encore en cours.
    const CA_STATUSES = new Set(['livre', 'change', 'echange_recu']);
    const ca = filtered.reduce((s, o) => (CA_STATUSES.has(o.status) ? s + (parseFloat(o.price) || 0) : s), 0);
    const livre = filtered.filter(o => o.status === 'livre').length;
    const refuse = filtered.filter(o => o.status === 'refuse').length;
    const annule = filtered.filter(o => o.status === 'annule').length;
    const denom = livre + refuse + annule;
    const tauxLiv = denom ? Math.round((livre / denom) * 100) : 0;
    const tauxRef = denom ? Math.round((refuse / denom) * 100) : 0;
    return { total, ca, tauxLiv, tauxRef };
  }, [filtered]);

  const dailyData = useMemo(() => {
    const map = {};
    for (let i = 0; i < period; i++) {
      const d = new Date(cutoff);
      d.setDate(d.getDate() + i);
      const key = `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`;
      map[key] = 0;
    }
    filtered.forEach(o => {
      const d = orderRefDate(o);
      if (!d) return;
      const key = `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`;
      if (key in map) map[key]++;
    });
    return Object.entries(map).map(([date, count]) => ({ date, count }));
  }, [filtered, period, cutoff]);

  const statusData = useMemo(() => {
    const keys = ['livre', 'refuse', 'annule', 'nouveau', 'en_suivi', 'reporter'];
    const map = {};
    keys.forEach(k => (map[k] = 0));
    filtered.forEach(o => { if (o.status in map) map[o.status]++; });
    return keys.map(k => ({ name: k, value: map[k] })).filter(x => x.value > 0);
  }, [filtered]);

  const cityData = useMemo(() => {
    const map = {};
    filtered.forEach(o => {
      const city = o.recipient?.city;
      if (city) map[city] = (map[city] || 0) + 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([city, count]) => ({ city, count }));
  }, [filtered]);

  const productData = useMemo(() => {
    const map = {};
    filtered.forEach(o => {
      const name = o.product?.name;
      if (name) map[name] = (map[name] || 0) + 1;
    });
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count }));
  }, [filtered]);

  const livreurData = useMemo(() => {
    const map = {};
    filtered.forEach(o => {
      const d = o.recipient?.delivery;
      const nom = typeof d === 'string' ? d : d?.nom;
      if (!nom) return;
      if (!map[nom]) map[nom] = { total: 0, livre: 0, refuse: 0 };
      map[nom].total++;
      if (o.status === 'livre') map[nom].livre++;
      if (o.status === 'refuse') map[nom].refuse++;
    });
    return Object.entries(map)
      .sort((a, b) => b[1].total - a[1].total)
      .map(([nom, d]) => ({
        nom,
        total: d.total,
        livre: d.livre,
        refuse: d.refuse,
        taux: d.livre + d.refuse > 0 ? Math.round((d.livre / (d.livre + d.refuse)) * 100) : null,
      }));
  }, [filtered]);

  const refusData = useMemo(() => {
    const REFUS = new Set(['refuse', 'annule', 'retour']);
    const DONE = new Set(['livre', 'refuse', 'annule', 'retour']);
    function build(keyFn) {
      const map = {};
      filtered.forEach(o => {
        if (!DONE.has(o.status)) return;
        const key = keyFn(o);
        if (!key) return;
        if (!map[key]) map[key] = { total: 0, refus: 0 };
        map[key].total++;
        if (REFUS.has(o.status)) map[key].refus++;
      });
      return Object.entries(map)
        .filter(([, d]) => d.total >= 2)
        .map(([nom, d]) => ({ nom, total: d.total, refus: d.refus, taux: Math.round((d.refus / d.total) * 100) }))
        .sort((a, b) => b.taux - a.taux || b.refus - a.refus)
        .slice(0, 6);
    }
    return {
      villes: build(o => o.recipient?.city),
      produits: build(o => o.products?.[0]?.name || o.product?.name),
      societes: build(o => {
        const d = o.recipient?.delivery;
        return typeof d === 'string' ? d : d?.nom;
      }),
    };
  }, [filtered]);

  function exportExcel() {
    const STATUS_LABELS = {
      nouveau: 'À confirmer', en_suivi: 'En suivi', reporter: 'Reporté',
      confirme: 'Confirmé', livre: 'Livré', refuse: 'Refusé',
      annule: 'Annulé', att_ramassage: 'Att. ramassage', expedier: 'Expédié',
      recu_livreur: 'Reçu livreur', change: 'Échange', pas_rep_lv: 'Pas rép. LV',
    };

    const rows = filtered.map(o => ({
      'ID': o.id,
      'Nom': o.recipient?.name || '',
      'Téléphone': o.recipient?.phone || '',
      'Ville': o.recipient?.city || '',
      'Adresse': o.recipient?.address || '',
      'Livreur': (typeof o.recipient?.delivery === 'string' ? o.recipient.delivery : o.recipient?.delivery?.nom) || '',
      'Produit': o.product?.name || '',
      'Taille': o.product?.size || '',
      'Qté': o.product?.qty || 1,
      'Prix (MAD)': parseFloat(o.price) || 0,
      'Statut': STATUS_LABELS[o.status] || o.status,
      'Note': o.note || '',
      'Date ajout': o.dateAdded || '',
      'Date maj': o.dateUpdated || '',
    }));

    const summary = [
      { Indicateur: 'Total commandes', Valeur: kpis.total },
      { Indicateur: "Chiffre d'affaires livré (MAD)", Valeur: kpis.ca },
      { Indicateur: 'Taux de livraison', Valeur: `${kpis.tauxLiv}%` },
      { Indicateur: 'Taux de refus', Valeur: `${kpis.tauxRef}%` },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Commandes');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'Résumé');

    const today = new Date().toLocaleDateString('fr-MA').replace(/\//g, '-');
    XLSX.writeFile(wb, `victoury-${period}j-${today}.xlsx`);
  }

  const periods = [7, 30, 90];
  const periodLabels = { 7: '7 jours', 30: '30 jours', 90: '90 jours' };

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6 bg-slate-50/60 min-h-full">
      <div className="space-y-3 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-3 pl-14 sm:pl-0">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-700">Statistiques</h1>
        <div className="flex gap-2 flex-wrap items-center">
          <input value={produitFiltre} onChange={e => setProduitFiltre(e.target.value)}
            placeholder="Produit (ex. hijab)…"
            className="w-full sm:w-44 px-3 py-2 rounded-xl text-sm border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-sky-200" />
          <div className="flex bg-slate-100 rounded-xl p-1">
            {periods.map(p => (
              <button key={p} onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                  period === p ? 'bg-white text-sky-600 shadow-sm' : 'text-slate-500'}`}>
                {periodLabels[p]}
              </button>
            ))}
          </div>
          <button
            onClick={exportExcel}
            disabled={filtered.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-emerald-50 text-emerald-700 border border-emerald-100 hover:bg-emerald-100 disabled:opacity-40 transition-colors"
          >
            <Download size={15} />
            Excel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard icon={ShoppingCart} value={kpis.total} label="Total commandes" color="bg-blue-500" />
        <KpiCard icon={DollarSign} value={`${kpis.ca.toLocaleString('fr-MA')} MAD`} label="Chiffre d'affaires (livré)" color="bg-emerald-500" />
        <KpiCard icon={TrendingUp} value={`${kpis.tauxLiv}%`} label="Taux de livraison" color="bg-green-500" />
        <KpiCard icon={TrendingDown} value={`${kpis.tauxRef}%`} label="Taux de refus" color="bg-red-500" />
      </div>

      <RapportTrimestriel orders={orders} />

      <RapportAnnuel orders={orders} />

      <MotifsRetour orders={filtered} />

      <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5">
        <h2 className="text-base font-semibold text-gray-700 mb-4">Commandes par jour</h2>
        {dailyData.length > 0 ? (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={dailyData} margin={{ top: 0, right: 10, left: -20, bottom: 0 }}>
              <XAxis dataKey="date" tick={{ fontSize: 11 }} interval={Math.floor(period / 7)} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" name="Commandes" fill="#3b82f6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-52 flex items-center justify-center text-gray-400 text-sm">Aucune donnée</div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5">
          <h2 className="text-base font-semibold text-gray-700 mb-4">Répartition des statuts</h2>
          {statusData.length > 0 ? (
            <div className="flex items-center gap-4">
              <ResponsiveContainer width="55%" height={180}>
                <PieChart>
                  <Pie data={statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70}>
                    {statusData.map((entry, i) => (
                      <Cell key={i} fill={STATUS_COLORS[entry.name] || '#94a3b8'} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v, n) => [v, n]} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-col gap-1.5 text-sm">
                {statusData.map((s, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: STATUS_COLORS[s.name] || '#94a3b8' }} />
                    <span className="text-gray-600 capitalize">{s.name.replace('_', ' ')}</span>
                    <span className="font-medium text-gray-800 ml-auto pl-2">{s.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-44 flex items-center justify-center text-gray-400 text-sm">Aucune donnée</div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5">
          <h2 className="text-base font-semibold text-gray-700 mb-4">Top villes</h2>
          {cityData.length > 0 ? (
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={cityData} layout="vertical" margin={{ top: 0, right: 20, left: 10, bottom: 0 }}>
                <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                <YAxis type="category" dataKey="city" tick={{ fontSize: 11 }} width={90} />
                <Tooltip />
                <Bar dataKey="count" name="Commandes" fill="#6366f1" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-44 flex items-center justify-center text-gray-400 text-sm">Aucune donnée</div>
          )}
        </div>
      </div>

      <MoroccoMap orders={filtered} />

      {sourcesDetail.length > 0 && (
        <CarteClassement
          titre={`D'où viennent les commandes${produitFiltre.trim() ? ` — ${produitFiltre.trim()}` : ''}`}
          sousTitre={`${filtered.length} commandes · Taux = livrées ÷ (livrées + perdues)`}
          cle="Source"
          lignes={sourcesDetail.map(r => ({ nom: r.source, total: r.total, livre: r.livre, taux: r.taux }))}
        />
      )}

      {villesDetail.length > 0 && (
        <CarteClassement
          titre={`Villes${produitFiltre.trim() ? ` — ${produitFiltre.trim()}` : ''}`}
          sousTitre="Les villes en vert livrent bien : les meilleures à cibler en pub."
          cle="Ville"
          lignes={villesDetail.map(r => ({ nom: r.ville, total: r.total, livre: r.livre, taux: r.taux }))}
        />
      )}

      <div className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5">
        <h2 className="text-base font-semibold text-gray-700 mb-4">Top produits</h2>
        {productData.length > 0 ? (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={productData} layout="vertical" margin={{ top: 0, right: 20, left: 10, bottom: 0 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={120} />
              <Tooltip />
              <Bar dataKey="count" name="Commandes" fill="#f59e0b" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-44 flex items-center justify-center text-gray-400 text-sm">Aucune donnée</div>
        )}
      </div>

      {livreurData.length > 0 && (
        <div>
          <h2 className="text-base font-semibold text-gray-700 mb-3">Performance livreurs</h2>
          <div className="border border-gray-200 rounded-xl overflow-hidden shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 uppercase text-xs">
                <tr>
                  <th className="px-4 py-3 text-left">Livreur</th>
                  <th className="px-4 py-3 text-center">Total</th>
                  <th className="px-4 py-3 text-center">Livré</th>
                  <th className="px-4 py-3 text-center">Refusé</th>
                  <th className="px-4 py-3 text-center">Taux livraison</th>
                </tr>
              </thead>
              <tbody>
                {livreurData.map((l, i) => (
                  <tr key={l.nom} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-4 py-3 font-medium text-gray-800">{l.nom}</td>
                    <td className="px-4 py-3 text-center text-gray-600">{l.total}</td>
                    <td className="px-4 py-3 text-center text-green-600 font-medium">{l.livre}</td>
                    <td className="px-4 py-3 text-center text-red-500 font-medium">{l.refuse}</td>
                    <td className="px-4 py-3 text-center">
                      {l.taux !== null ? (
                        <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${l.taux >= 70 ? 'bg-green-100 text-green-700' : l.taux >= 50 ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-600'}`}>
                          {l.taux}%
                        </span>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(refusData.villes.length > 0 || refusData.produits.length > 0 || refusData.societes.length > 0) && (
        <div>
          <h2 className="text-base font-semibold text-gray-700 mb-3">Taux de refus / retour</h2>
          <p className="text-xs text-gray-400 mb-3">Refusé + Annulé + Retour sur le total des commandes terminées (livrées incluses)</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { title: 'Par ville', rows: refusData.villes },
              { title: 'Par produit', rows: refusData.produits },
              { title: 'Par société', rows: refusData.societes },
            ].map(({ title, rows }) => (
              <div key={title} className="border border-gray-200 rounded-xl overflow-hidden shadow-sm bg-white">
                <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-200">
                  <h3 className="text-sm font-semibold text-gray-700">{title}</h3>
                </div>
                {rows.length === 0 ? (
                  <p className="text-gray-400 text-xs text-center py-6">Aucune donnée</p>
                ) : (
                  <table className="w-full text-sm">
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={r.nom} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                          <td className="px-4 py-2.5 text-gray-800 text-xs font-medium truncate max-w-[120px]">{r.nom}</td>
                          <td className="px-2 py-2.5 text-center text-gray-400 text-xs whitespace-nowrap">{r.refus}/{r.total}</td>
                          <td className="px-4 py-2.5 text-right">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${r.taux >= 50 ? 'bg-red-100 text-red-600' : r.taux >= 25 ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'}`}>
                              {r.taux}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
