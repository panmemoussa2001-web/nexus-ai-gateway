import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  ClipboardList,
  CreditCard,
  Download,
  FileText,
  Flag,
  Heart,
  HelpCircle,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Percent,
  PlusCircle,
  Receipt,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Sun,
  Tag,
  TrendingUp,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { MoneyFlowLogo } from './MoneyFlowLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { useMoneyFlow, type MfPageId, type MfWorkspace } from '../context/MoneyFlowContext';
import { MF_CURRENCIES, MF_LANGUAGES, type MfCurrency, type MfLang } from '../i18n';

interface NavItem {
  id: MfPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    settings,
    page,
    workspace,
    theme,
    lang,
    currency,
    unreadNotifications,
    cartCount,
    navigate,
    setWorkspace,
    setTheme,
    setLang,
    setCurrency,
    logout,
    t,
  } = useMoneyFlow();
  const [mobileOpen, setMobileOpen] = useState(false);

  const clientNav: NavItem[] = [
    { id: 'client-dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'client-services', label: 'Explorer les services', icon: Search },
    { id: 'client-freelancers', label: 'Trouver des freelances', icon: Users },
    { id: 'client-missions', label: 'Missions', icon: Briefcase },
    { id: 'shop', label: 'Boutique numérique', icon: ShoppingBag, badge: cartCount },
    { id: 'client-orders', label: 'Mes commandes', icon: ClipboardList },
    { id: 'client-favorites', label: 'Mes favoris', icon: Heart },
    { id: 'client-messages', label: 'Mes messages', icon: MessageSquare },
    { id: 'client-payments', label: 'Mes paiements', icon: CreditCard },
    { id: 'client-invoices', label: 'Mes factures', icon: Receipt },
    { id: 'client-claims', label: 'Mes réclamations', icon: AlertTriangle },
    { id: 'client-notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
    { id: 'client-profile', label: 'Mon profil', icon: User },
    { id: 'client-settings', label: 'Paramètres', icon: Settings },
    { id: 'client-help', label: 'Centre d’aide', icon: HelpCircle },
  ];

  const sellerNav: NavItem[] = [
    { id: 'seller-dashboard', label: 'Vue générale', icon: LayoutDashboard },
    { id: 'seller-services', label: 'Mes services', icon: Store },
    { id: 'seller-add-service', label: 'Ajouter un service', icon: PlusCircle },
    { id: 'seller-orders', label: 'Mes commandes', icon: ClipboardList },
    { id: 'seller-missions', label: 'Mes missions', icon: Briefcase },
    { id: 'seller-applications', label: 'Candidatures', icon: FileText },
    { id: 'seller-clients', label: 'Mes clients', icon: Users },
    { id: 'seller-messages', label: 'Messages', icon: MessageSquare },
    { id: 'seller-revenue', label: 'Revenus', icon: TrendingUp },
    { id: 'seller-wallet', label: 'Portefeuille', icon: Wallet },
    { id: 'seller-withdrawals', label: 'Retraits', icon: CreditCard },
    { id: 'seller-reviews', label: 'Évaluations', icon: Star },
    { id: 'seller-stats', label: 'Statistiques', icon: BarChart3 },
    { id: 'seller-promotions', label: 'Promotions', icon: Tag },
    { id: 'seller-settings', label: 'Paramètres vendeur', icon: Settings },
  ];

  const adminNav: NavItem[] = [
    { id: 'admin-overview', label: 'Vue générale', icon: LayoutDashboard },
    { id: 'admin-users', label: 'Utilisateurs', icon: Users },
    { id: 'admin-clients', label: 'Clients', icon: User },
    { id: 'admin-sellers', label: 'Vendeurs', icon: Store },
    { id: 'admin-companies', label: 'Entreprises', icon: Building2 },
    { id: 'admin-services', label: 'Services', icon: Search },
    { id: 'admin-missions', label: 'Missions', icon: Briefcase },
    { id: 'admin-orders', label: 'Commandes', icon: ClipboardList },
    { id: 'admin-products', label: 'Produits numériques', icon: ShoppingBag },
    { id: 'admin-payments', label: 'Paiements', icon: CreditCard },
    { id: 'admin-withdrawals', label: 'Retraits', icon: Wallet },
    { id: 'admin-commissions', label: 'Commissions', icon: Percent },
    { id: 'admin-subscriptions', label: 'Abonnements', icon: Receipt },
    { id: 'admin-claims', label: 'Réclamations', icon: AlertTriangle },
    { id: 'admin-reports', label: 'Signalements', icon: Flag },
    { id: 'admin-notifications', label: 'Notifications', icon: Bell },
    { id: 'admin-exports', label: 'Rapports', icon: Download },
    { id: 'admin-stats', label: 'Statistiques', icon: BarChart3 },
    { id: 'admin-settings', label: 'Paramètres globaux', icon: Settings },
    { id: 'admin-security', label: 'Sécurité', icon: Lock },
    { id: 'admin-audit', label: 'Journaux d’activité', icon: Activity },
  ];

  const activeNav =
    workspace === 'admin' && user?.role === 'admin'
      ? adminNav
      : workspace === 'seller'
        ? sellerNav
        : clientNav;

  const handleSwitchWorkspace = (w: MfWorkspace) => {
    setWorkspace(w);
    if (w === 'client') navigate('client-dashboard');
    else if (w === 'seller') navigate('seller-dashboard');
    else if (w === 'admin') navigate('admin-overview');
    setMobileOpen(false);
  };

  const handleNavClick = (id: MfPageId) => {
    navigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#101B35] text-white">
      <div className="flex h-16 items-center justify-between px-4 border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => navigate('landing')}
          className="cursor-pointer text-left"
        >
          <MoneyFlowLogo
            size="sm"
            inverted
            platformName={settings.platformName}
            logoUrl={settings.logoUrl}
          />
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-slate-300 hover:bg-white/10 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Workspace switcher */}
      <div className="p-3 border-b border-white/10 shrink-0">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0B1428] p-1">
          <button
            type="button"
            onClick={() => handleSwitchWorkspace('client')}
            className={`rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
              workspace === 'client'
                ? 'bg-[#16C7B2] text-[#101B35]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Client
          </button>
          <button
            type="button"
            onClick={() => handleSwitchWorkspace('seller')}
            className={`rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
              workspace === 'seller'
                ? 'bg-[#16C7B2] text-[#101B35]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Vendeur
          </button>
        </div>
        {user?.role === 'admin' && (
          <button
            type="button"
            onClick={() => handleSwitchWorkspace('admin')}
            className={`mt-1.5 w-full flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
              workspace === 'admin'
                ? 'bg-[#D9AD57] text-[#101B35]'
                : 'border border-[#D9AD57]/40 text-[#D9AD57] hover:bg-[#D9AD57]/10'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            Administration
          </button>
        )}
      </div>

      {/* Navigation items */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
        <button
          type="button"
          onClick={() => handleNavClick('ai-assistant')}
          className={`mb-2 w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
            page === 'ai-assistant'
              ? 'bg-[#D9AD57] text-[#101B35]'
              : 'bg-[#16C7B2]/15 text-[#16C7B2] hover:bg-[#16C7B2]/25'
          }`}
        >
          <Sparkles className="h-4 w-4 shrink-0" />
          <span className="truncate">{t('ai_assistant')}</span>
        </button>

        {activeNav.map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold transition cursor-pointer ${
                active
                  ? 'bg-[#16C7B2] text-[#101B35] font-bold'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    active ? 'bg-[#101B35] text-white' : 'bg-[#D9AD57] text-[#101B35]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Sidebar footer */}
      <div className="border-t border-white/10 p-3 space-y-2 shrink-0">
        {user ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-white">{user.fullName}</p>
              <p className="truncate text-[11px] text-slate-400">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              title={t('logout')}
              className="rounded-lg p-2 text-slate-300 hover:bg-rose-500/20 hover:text-rose-300 transition cursor-pointer shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => navigate('login')}
              className="rounded-lg border border-white/20 py-2 text-xs font-bold text-white cursor-pointer"
            >
              Connexion
            </button>
            <button
              type="button"
              onClick={() => navigate('register')}
              className="rounded-lg bg-[#16C7B2] py-2 text-xs font-bold text-[#101B35] cursor-pointer"
            >
              Inscription
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F6FA] dark:bg-[#101B35] text-[#172033] dark:text-white flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-white/10 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/50 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#162344]/95 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Ouvrir le menu"
              className="lg:hidden rounded-lg border border-slate-200 dark:border-white/15 p-2 text-slate-700 dark:text-white cursor-pointer shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('landing')}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-300 hover:text-[#16C7B2] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Home className="h-3.5 w-3.5" />
              Accueil
            </button>
            <span className="hidden sm:inline text-slate-300 dark:text-white/20">/</span>
            <span className="truncate text-sm font-bold text-[#101B35] dark:text-white">
              {workspace === 'admin'
                ? 'Administration'
                : workspace === 'seller'
                  ? 'Espace Vendeur'
                  : 'Espace Client'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton className="hidden sm:inline-flex" />
            <select
              aria-label="Devise"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as MfCurrency)}
              className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-2 py-1.5 text-xs font-bold text-[#172033] dark:text-white"
            >
              {MF_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>
            <select
              aria-label="Langue"
              value={lang}
              onChange={(e) => setLang(e.target.value as MfLang)}
              className="hidden sm:block rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-2 py-1.5 text-xs font-bold text-[#172033] dark:text-white"
            >
              {MF_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.code.toUpperCase()}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Changer de thème"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] text-slate-700 dark:text-white cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-[#D9AD57]" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => navigate('client-notifications')}
              aria-label="Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] text-slate-700 dark:text-white cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D9AD57] px-1 text-[10px] font-extrabold text-[#101B35]">
                  {unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {settings.maintenanceMode && user?.role !== 'admin' && (
            <div className="mb-6 rounded-xl border border-[#D9AD57]/50 bg-[#D9AD57]/10 p-4 text-sm font-semibold text-[#101B35] dark:text-[#D9AD57]">
              Maintenance en cours : {settings.maintenanceMessage || 'Certaines fonctionnalités sont temporairement limitées.'}
            </div>
          )}
          {children}
        </main>

        <footer className="border-t border-slate-200 dark:border-white/10 px-4 py-4 sm:px-6 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {t('copyright')}
        </footer>
      </div>
    </div>
  );
};
