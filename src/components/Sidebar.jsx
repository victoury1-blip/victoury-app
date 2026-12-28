import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { cloudGet, cloudSet } from '../lib/cloudSettings';
import { usePermissions } from '../lib/permissions';
import { useToast } from './Toast';
import {
  LayoutDashboard, ShoppingCart, Package, Archive, Store,
  Truck, RotateCcw, BarChart2, MapPin, ChevronDown, Activity,
  ChevronRight, Menu, Settings, FileText, TrendingUp, Shield, X,
  Camera, Mail, Lock, Eye, EyeOff, Save, CheckCircle2, User, FileSpreadsheet, Car, PackageX, AlertTriangle, Boxes, Landmark } from 'lucide-react';
import { COLIS_PIPELINE_SET as COLIS_PIPE } from '../data/colisPipeline';
import { estColisRetour, estRecu, lireRecuIdsLocal } from '../lib/colisRetours';
import { reservationEnAttente, dansOngletReserve, statutCorrespond } from '../lib/reservation';
import { useStatuses } from '../contexts/StatusContext';
import { risqueColis, dejaTraite } from '../lib/colisDanger';
import { AFFILIATE_LIST } from '../lib/affiliatePlatforms';
import { ORDER_TABS, tabPath } from '../data/orderTabs';
import { estRelance } from './orders/BadgeRelance';
import { commandesDuLivreur } from '../lib/espaceLivreur';

/* Ordre = fréquence d'usage sur une journée de travail. Les pages ouvertes en
 * permanence (commandes, colis, factures, profit, ramassage, retour) viennent
 * d'abord ; celles que l'on consulte de temps en temps (statistiques, réglages,
 * imports) suivent. Le menu se lit du plus courant au plus rare, sans faire
 * défiler pour atteindre ce qu'on ouvre vingt fois par jour.
 */
/* Couleur du compteur de chaque onglet de commandes : on reconnaît l'onglet
   d'un coup d'œil (rouge par défaut pour les autres). */
const COULEUR_BADGE_ONGLET = {
  a_confirmer: 'bg-blue-600',
  reserve: 'bg-violet-600',
  relance: 'bg-pink-600',
  en_suivi: 'bg-amber-500',
  reporter: 'bg-violet-600',
  confirme: 'bg-green-600',
  att_stock: 'bg-orange-500',
};

/* Espace livreur : ses colis à ramasser, sa liste de colis, ses factures. */
const LIVREUR_ITEMS = [
  { path: '/livreur/ramassage', label: 'À ramasser', icon: Truck, badge: 'aRamasser' },
  { path: '/liste-colis', label: 'Liste des Colis', icon: Package, badge: 'expedies' },
  { path: '/factures', label: 'Factures', icon: FileText },
];

const NAV_ITEMS = [
  { path: '/dashboard',   label: 'Tableau de bord', icon: LayoutDashboard },
  {
    path: '/commandes',
    label: 'Commandes',
    icon: ShoppingCart,
    children: [
      /* Déduits des onglets : la liste recopiée ici divergeait de la page, et le
         compteur du menu ne montrait alors pas les mêmes commandes. */
      ...ORDER_TABS.map(t => ({ path: tabPath(t.id), label: t.label, statuses: t.noBadge ? null : t.statuses, reserve: !!t.reserve, pipeline: !!t.pipeline, parLibelle: t.parLibelle || null, relance: !!t.relance, sansRelance: !!t.sansRelance, couleurBadge: COULEUR_BADGE_ONGLET[t.id] })),
    ],
  },
  { path: '/liste-colis', label: 'Liste des Colis', icon: Package, perm: 'liste_colis' },
  /* Juste sous la Liste des Colis : les colis refusés / annulés, pour suivre
     ceux que la société de livraison n'a pas encore rendus (badge = non reçus). */
  /* Colis qu'Ozon signale en difficulté (injoignable, refus…) : à rappeler le jour même. */
  { path: '/colis-danger', label: 'Colis en danger', icon: AlertTriangle, perm: 'liste_colis', badge: 'colisDanger' },
  { path: '/colis-retours', label: 'Retours & Annulés', icon: PackageX, perm: 'liste_colis', badge: 'retoursNonRecus' },
  { path: '/factures',    label: 'Factures',        icon: FileText, perm: 'factures' },
  { path: '/profit',      label: 'Profit',          icon: TrendingUp, perm: 'profit' },
  { path: '/auto-entrepreneur', label: 'Auto-entrepreneur', icon: Landmark, perm: 'profit' },
  { path: '/fournisseur', label: 'Fournisseur',     icon: Truck, perm: 'stock' },
  { path: '/voiture',     label: 'Voiture',         icon: Car, perm: 'voiture' },
  {
    path: '/ramassage',
    label: 'Ramassage',
    icon: Truck,
    perm: 'ramassage',
    children: [
      { path: '/ramassage/scanner', label: 'Scanner' },
      { path: '/ramassage/bons',    label: 'Bon' },
    ],
  },
  {
    path: '/retour',
    label: 'Retour',
    icon: RotateCcw,
    perm: 'retour',
    children: [
      { path: '/retour/scanner', label: 'Scanner' },
      { path: '/retour/bons',    label: 'Liste des Bons' },
    ],
  },

  /* ── Consultées ponctuellement ── */
  { path: '/stock',       label: 'Stock',           icon: Archive, perm: 'stock' },
  /* Où sont les pièces et l'argent : livreur, retours, local, défectueux. */
  { path: '/ma-marchandise', label: 'Ma marchandise', icon: Boxes, perm: 'stock' },
  /* Une seule entrée pour toutes les plateformes d'affiliation : une ligne par
     plateforme allongeait le menu à chaque ajout, alors qu'elles font le même
     travail. Les sous-entrées se déduisent de la liste des plateformes. */
  {
    path: '/affiliations',
    label: 'Affiliations',
    icon: Store,
    children: AFFILIATE_LIST.map(p => ({
      path: p.path,
      label: p.label.replace(/ Affiliate$/, ''),
      statuses: [`${p.statusPrefix}_nouveau`],
    })),
  },
  { path: '/analytics',   label: 'Statistiques',    icon: Activity },
  { path: '/etats',       label: 'États',           icon: BarChart2, perm: 'etats' },
  { path: '/import-sheets', label: 'Google Sheets', icon: FileSpreadsheet, perm: 'liste_colis' },
  { path: '/livraison',   label: 'Livraison',       icon: MapPin, perm: 'livraison' },
  { path: '/moderateurs', label: 'Modérateurs',     icon: Shield, adminOnly: true },
  { path: '/reglage',     label: 'Paramètres',      icon: Settings, perm: 'reglages' },
];

function ProfileModal({ onClose, session }) {
  const toast = useToast();
  const [profile, setProfile] = useState(() => {
    try { return JSON.parse(localStorage.getItem('victoury_profile') || '{}'); } catch { return {}; }
  });
  const [saved, setSaved] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [showPwField, setShowPwField] = useState({ current: false, next: false, confirm: false });
  const [pwMsg, setPwMsg] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    cloudGet('victoury_profile').then(data => {
      if (data && typeof data === 'object') {
        setProfile(data);
        localStorage.setItem('victoury_profile', JSON.stringify(data));
      }
    });
  }, []);

  function saveProfile(p) {
    setProfile(p);
    localStorage.setItem('victoury_profile', JSON.stringify(p));
    cloudSet('victoury_profile', p);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function handleAvatar(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 500_000) { toast.warning('Image trop grande (max 500 KB)'); return; }
    const reader = new FileReader();
    reader.onload = ev => saveProfile({ ...profile, avatar: ev.target.result });
    reader.readAsDataURL(file);
  }

  async function changePassword() {
    setPwMsg(null);
    if (!pw.next || pw.next.length < 6) { setPwMsg({ type: 'error', text: 'Le mot de passe doit contenir au moins 6 caractères' }); return; }
    if (pw.next !== pw.confirm) { setPwMsg({ type: 'error', text: 'Les mots de passe ne correspondent pas' }); return; }
    const { error } = await supabase.auth.updateUser({ password: pw.next });
    if (error) { setPwMsg({ type: 'error', text: error.message }); return; }
    setPwMsg({ type: 'success', text: 'Mot de passe modifié ! Utilisez le nouveau mot de passe sur vos autres appareils.' });
    setPw({ current: '', next: '', confirm: '' });
  }

  const email = session?.user?.email || '';

  return (
    <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2"><User size={18} className="text-blue-600" /> Mon Profil</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X size={16} className="text-gray-400" /></button>
        </div>

        <div className="p-6 space-y-6">
          {/* Avatar */}
          <div className="flex flex-col items-center">
            <div className="relative group">
              {profile.avatar ? (
                <img src={profile.avatar} alt="avatar" className="w-24 h-24 rounded-full object-cover border-4 border-blue-100" />
              ) : (
                <div className="w-24 h-24 rounded-full bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center text-3xl font-bold border-4 border-blue-100">
                  {(profile.name || email || 'V')[0].toUpperCase()}
                </div>
              )}
              <button
                onClick={() => fileRef.current?.click()}
                className="absolute bottom-0 right-0 w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center shadow-lg hover:bg-blue-700 transition"
              >
                <Camera size={14} />
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAvatar} />
            </div>
            {profile.avatar && (
              <button onClick={() => saveProfile({ ...profile, avatar: null })} className="text-xs text-red-500 mt-2 hover:underline">Supprimer la photo</button>
            )}
          </div>

          {/* Name */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Nom complet</label>
            <input
              type="text"
              value={profile.name || ''}
              onChange={e => saveProfile({ ...profile, name: e.target.value })}
              placeholder="Votre nom"
              className="w-full px-4 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
            />
          </div>

          {/* Email (read-only) */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">Email</label>
            <div className="flex items-center gap-2 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-600">
              <Mail size={14} className="text-gray-400" />
              {email}
            </div>
          </div>

          {/* Password change */}
          <div className="border-t border-gray-100 pt-4">
            <button onClick={() => setShowPw(!showPw)} className="flex items-center gap-2 text-sm font-semibold text-gray-700 hover:text-blue-600 transition">
              <Lock size={14} />
              Changer le mot de passe
              <ChevronDown size={14} className={`transition-transform ${showPw ? 'rotate-180' : ''}`} />
            </button>

            {showPw && (
              <div className="mt-3 space-y-3">
                <div className="relative">
                  <input
                    type={showPwField.next ? 'text' : 'password'}
                    value={pw.next}
                    onChange={e => setPw({ ...pw, next: e.target.value })}
                    placeholder="Nouveau mot de passe"
                    className="w-full px-4 py-2.5 pr-10 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
                  />
                  <button type="button" onClick={() => setShowPwField(p => ({ ...p, next: !p.next }))} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showPwField.next ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPwField.confirm ? 'text' : 'password'}
                    value={pw.confirm}
                    onChange={e => setPw({ ...pw, confirm: e.target.value })}
                    placeholder="Confirmer le nouveau mot de passe"
                    className="w-full px-4 py-2.5 pr-10 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
                  />
                  <button type="button" onClick={() => setShowPwField(p => ({ ...p, confirm: !p.confirm }))} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    {showPwField.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {pwMsg && (
                  <p className={`text-xs font-medium ${pwMsg.type === 'error' ? 'text-red-500' : 'text-green-600'}`}>{pwMsg.text}</p>
                )}
                <button onClick={changePassword} className="px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition">
                  Enregistrer le mot de passe
                </button>
              </div>
            )}
          </div>

          {saved && (
            <div className="flex items-center gap-2 text-green-600 text-xs font-medium bg-green-50 px-3 py-2 rounded-lg">
              <CheckCircle2 size={14} /> Profil enregistré et synchronisé
            </div>
          )}

          {/* Déconnexion */}
          <div className="border-t border-gray-100 pt-4">
            <button
              onClick={() => supabase.auth.signOut()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-red-50 text-red-600 text-sm font-semibold rounded-lg hover:bg-red-100 transition border border-red-200"
            >
              Déconnexion
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Sidebar({ orders = [], session }) {
  const { statuses } = useStatuses();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenus, setOpenMenus] = useState({ '/commandes': true });
  const [showProfile, setShowProfile] = useState(false);
  const [profile, setProfile] = useState(() => {
    try { return JSON.parse(localStorage.getItem('victoury_profile') || '{}'); } catch { return {}; }
  });

  useEffect(() => {
    const handler = () => {
      try { setProfile(JSON.parse(localStorage.getItem('victoury_profile') || '{}')); } catch {}
    };
    window.addEventListener('storage', handler);
    const interval = setInterval(handler, 5000);
    return () => { window.removeEventListener('storage', handler); clearInterval(interval); };
  }, []);
  const navigate = useNavigate();
  const location = useLocation();
  const { hasPermission, isAdmin, currentModerator, livreurLie } = usePermissions();

  // Close mobile sidebar on route change
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  // Ouvre la fiche profil depuis un déclencheur externe (photo du Dashboard).
  useEffect(() => {
    const open = () => setShowProfile(true);
    window.addEventListener('open-profile', open);
    return () => window.removeEventListener('open-profile', open);
  }, []);

  // Colis refusés / annulés pas encore rentrés au local (badge du menu).
  const retoursNonRecus = React.useMemo(() => {
    const recuIds = lireRecuIdsLocal();
    return (orders || []).filter(o => estColisRetour(o) && !estRecu(o, recuIds)).length;
  }, [orders]);

  // Colis en danger pas encore traités (badge du menu, voir ColisDangerPage).
  // Recalculé aussi quand un colis est marqué « Traité » (avant, le badge
  // restait sur l'ancien nombre jusqu'au prochain changement de commande).
  const [majTraites, setMajTraites] = React.useState(0);
  React.useEffect(() => {
    const maj = () => setMajTraites(n => n + 1);
    window.addEventListener('colis-danger:maj', maj);
    window.addEventListener('storage', maj);
    import('../lib/cloudSettings').then(({ cloudGet }) => cloudGet('victoury_colis_danger_traites')).then(r => {
      if (!r || typeof r !== 'object') return;
      try {
        const local = JSON.parse(localStorage.getItem('victoury_colis_danger_traites') || '{}');
        localStorage.setItem('victoury_colis_danger_traites', JSON.stringify({ ...local, ...r }));
      } catch { /* quota */ }
      maj();
    }).catch(() => {});
    return () => { window.removeEventListener('colis-danger:maj', maj); window.removeEventListener('storage', maj); };
  }, []);
  // Espace livreur : colis à ramasser / expédiés (chez lui).
  const compteLivreur = React.useMemo(() => {
    if (!livreurLie) return { aRamasser: 0, expedies: 0 };
    const siens = commandesDuLivreur(orders, livreurLie);
    return { aRamasser: siens.filter(o => o.status === 'att_ramassage').length, expedies: siens.filter(o => o.status === 'expedier').length };
  }, [orders, livreurLie]);

  const colisDanger = React.useMemo(() => {
    let traites = {};
    try { traites = JSON.parse(localStorage.getItem('victoury_colis_danger_traites') || '{}'); } catch { /* vide */ }
    return (orders || []).filter(o => risqueColis(o) && !dejaTraite(o, traites)).length;
  }, [orders, majTraites]);

  const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/');

  const visibleItems = livreurLie ? LIVREUR_ITEMS : NAV_ITEMS.filter(item => {
    if (item.adminOnly) return isAdmin;
    if (item.perm) return hasPermission(item.perm);
    return true;
  });

  function handleNav(path) {
    // Re-clic sur l'onglet déjà actif → signal d'actualisation (reset recherche/filtre/page).
    if (path === location.pathname) {
      window.dispatchEvent(new CustomEvent('route-reclick', { detail: { path } }));
    }
    navigate(path);
    setMobileOpen(false);
  }
  // Clic sur un lien de navigation : clic gauche simple → navigation interne (SPA) ;
  // Cmd/Ctrl/Shift/clic-molette → on laisse le navigateur (ouvrir dans un nouvel onglet…).
  function navClick(e, path) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    handleNav(path);
  }

  const sidebarContent = (isMobile) => (
    <>
      {/* Logo */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-gray-100">
        {(!collapsed || isMobile) && (() => {
          let inner;
          try {
            const cfg = JSON.parse(localStorage.getItem('victoury_app_config') || '{}');
            inner = cfg.appLogo
              ? <img src={cfg.appLogo} alt="" className="h-12 object-contain" />
              : <span className="text-xl font-black tracking-widest text-gray-900 uppercase">{cfg.appName || 'VICTOURY'}</span>;
          } catch {
            inner = <span className="text-xl font-black tracking-widest text-gray-900 uppercase">VICTOURY</span>;
          }
          return (
            <a href="https://victoury-maroc.com" target="_blank" rel="noopener noreferrer" title="Aller sur victoury-maroc.com" className="hover:opacity-80 transition-opacity">
              {inner}
            </a>
          );
        })()}
        {isMobile ? (
          <button onClick={() => setMobileOpen(false)} className="p-1 rounded hover:bg-gray-100 text-gray-500">
            <X size={20} />
          </button>
        ) : (
          <button onClick={() => setCollapsed(!collapsed)} className="p-1 rounded hover:bg-gray-100 text-gray-500">
            <Menu size={18} />
          </button>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-2">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const showLabel = isMobile || !collapsed;

          if (item.children) {
            return (
              <div key={item.path}>
                <button
                  onClick={() => { if (!isMobile) handleNav(item.children[0]?.path || item.path); setOpenMenus(prev => ({ ...prev, [item.path]: !prev[item.path] })); }}
                  className={`w-full flex items-center gap-2 px-4 py-2.5 text-sm transition-colors ${isActive(item.path) ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50'}`}
                >
                  <Icon size={16} className="shrink-0" />
                  {showLabel && (
                    <>
                      <span className="flex-1 text-left">{item.label}</span>
                      {openMenus[item.path] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </>
                  )}
                </button>
                {openMenus[item.path] && showLabel && (
                  <div className="pl-8">
                    {item.children.map((child) => {
                      // Certains sous-menus (Ramassage, Retour) n'ont pas de `statuses` :
                      // pas de badge de comptage pour eux (sinon .includes plante).
                      const count = child.statuses ? orders.filter(o => {
                        const hidden = COLIS_PIPE.has(o.status)
                          || (o.trackingNumber && o.validated);
                        if (hidden && !child.pipeline) return false;
                        if (child.parLibelle) return statutCorrespond(o.status, statuses, child.parLibelle);
                        if (child.reserve) return dansOngletReserve(o, statuses);
                        if (reservationEnAttente(o)) return false;
                        if (child.relance && !estRelance(o)) return false;
                        if (child.sansRelance && estRelance(o)) return false;
                        return child.statuses.includes(o.status);
                      }).length : 0;
                      const active = location.pathname === child.path;
                      return (
                        <a
                          key={child.path}
                          href={child.path}
                          onClick={(e) => navClick(e, child.path)}
                          className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors mb-0.5 no-underline ${active ? 'bg-blue-600 text-white font-semibold' : 'text-gray-600 hover:bg-gray-100'}`}
                        >
                          <span>{child.label}</span>
                          {count > 0 && (
                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full min-w-[20px] text-center ${active ? 'bg-white text-blue-600' : `${child.couleurBadge || 'bg-red-500'} text-white`}`}>
                              {count}
                            </span>
                          )}
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          const active = isActive(item.path);
          const itemBadge = item.badge === 'retoursNonRecus' ? retoursNonRecus : item.badge === 'colisDanger' ? colisDanger
            : item.badge === 'aRamasser' ? compteLivreur.aRamasser : item.badge === 'expedies' ? compteLivreur.expedies : 0;
          return (
            <a
              key={item.path}
              href={item.path}
              onClick={(e) => navClick(e, item.path)}
              className={`relative w-full flex items-center gap-2 px-4 py-2.5 text-sm transition-colors no-underline ${active ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50'}`}
            >
              <Icon size={16} className="shrink-0" />
              {showLabel && <span className="flex-1 text-left">{item.label}</span>}
              {itemBadge > 0 && (
                <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full min-w-[20px] text-center ${active ? 'bg-blue-600 text-white' : 'bg-red-500 text-white'} ${!showLabel ? 'absolute right-1 top-1' : ''}`}>
                  {itemBadge}
                </span>
              )}
            </a>
          );
        })}
      </nav>

    </>
  );

  return (
    <>
      {/* Mobile: hamburger button fixed top-left */}
      <button
        onClick={() => setMobileOpen(true)}
        className="fixed top-[calc(env(safe-area-inset-top)+0.75rem)] left-3 z-40 p-2 bg-white border border-gray-200 rounded-lg shadow-sm text-gray-700 sm:hidden"
      >
        <Menu size={20} />
      </button>

      {/* Mobile: overlay sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 sm:hidden" onClick={() => setMobileOpen(false)}>
          <div className="fixed inset-0 bg-black/40" />
          <aside className="relative w-64 h-full bg-white flex flex-col shadow-2xl pt-[env(safe-area-inset-top)]" onClick={e => e.stopPropagation()}>
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Desktop: normal sidebar */}
      <aside className={`${collapsed ? 'w-16' : 'w-56'} bg-white border-r border-gray-200 flex-col transition-all duration-200 shrink-0 h-screen hidden sm:flex`}>
        {sidebarContent(false)}
      </aside>

      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} session={session} />}
    </>
  );
}
