import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  CheckSquare,
  Compass,
  CreditCard,
  FileText,
  Globe,
  Home,
  Inbox,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  LogIn,
  Menu,
  MessageSquare,
  Play,
  Plug,
  Settings as SettingsIcon,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  TrendingUp,
  UserCircle2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../../shared/i18n';
import { useNexus } from '../state/NexusContext';
import { Language, PageId } from '../types/nexus';
import { NexusLogo } from './NexusLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface NavItem {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentPage,
    navigate,
    approvals,
    settings,
    user,
    workspaceMode,
    workspaceSyncError,
    publicAppConfig,
    updateLocalePreferences,
    t,
  } = useNexus();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLanguageChange = (nextLang: string) => {
    void updateLocalePreferences({ language: nextLang as Language });
  };

  const pendingCount = approvals.filter((a) => a.status === 'pending').length;
  const isOwnerAdmin = workspaceMode === 'account' && user?.role === 'admin';

  const navGroups: Array<{ label: string; items: NavItem[] }> = [
    {
      label: t.nav.overviewGroup,
      items: [
        { id: 'landing', label: t.nav.landing, icon: Home },
        { id: 'presentation', label: t.nav.presentation, icon: Compass },
        { id: 'features', label: t.nav.features, icon: Layers },
        { id: 'subscriptions', label: t.nav.subscriptions, icon: Sparkles },
        { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
      ],
    },
    ...(!user
      ? [
          {
            label: t.nav.authGroup,
            items: [
              { id: 'register' as PageId, label: t.nav.register, icon: UserPlus },
              { id: 'login' as PageId, label: t.nav.login, icon: LogIn },
              { id: 'verify-code' as PageId, label: t.nav.verifyCode, icon: ShieldCheck },
              { id: 'forgot-password' as PageId, label: t.nav.forgotPassword, icon: Lock },
            ],
          },
        ]
      : []),
    {
      label: t.nav.governanceGroup,
      items: [
        { id: 'agents', label: t.nav.agents, icon: Bot },
        { id: 'policies', label: t.nav.policies, icon: Shield },
        { id: 'simulator', label: t.nav.simulator, icon: Play },
        {
          id: 'approvals',
          label: t.nav.approvals,
          icon: CheckSquare,
          badge: pendingCount > 0 ? pendingCount : undefined,
        },
        { id: 'audit', label: t.nav.audit, icon: FileText },
        { id: 'analytics', label: t.nav.analytics, icon: BarChart3 },
      ],
    },
    {
      label: t.nav.enterpriseSpaceGroup,
      items: [
        { id: 'api', label: t.nav.api, icon: KeyRound },
        { id: 'billing', label: t.nav.billing, icon: CreditCard },
        { id: 'organizations', label: t.nav.organizations, icon: Users },
        { id: 'integrations', label: t.nav.integrations, icon: Plug },
        { id: 'messaging', label: t.nav.messaging, icon: MessageSquare },
      ],
    },
    ...(isOwnerAdmin
      ? [
          {
            label: t.nav.ownerSpaceGroup,
            items: [
              { id: 'owner-control' as PageId, label: t.nav.ownerControl, icon: Sliders },
              { id: 'owner-revenue' as PageId, label: t.nav.ownerRevenue, icon: TrendingUp },
              { id: 'owner-clients' as PageId, label: t.nav.ownerClients, icon: Building2 },
              { id: 'owner-contacts' as PageId, label: t.nav.ownerContacts, icon: Inbox },
              { id: 'owner-messaging' as PageId, label: t.nav.ownerMessaging, icon: MessageSquare },
              { id: 'owner-security' as PageId, label: t.nav.ownerSecurity, icon: Lock },
              { id: 'owner-auth-diagnostics' as PageId, label: t.nav.ownerAuthDiagnostics, icon: Activity },
            ],
          },
        ]
      : []),
    {
      label: t.nav.systemGroup,
      items: [
        { id: 'account', label: t.nav.account, icon: UserCircle2 },
        { id: 'settings', label: t.nav.settings, icon: SettingsIcon },
        { id: 'documentation', label: t.nav.documentation, icon: BookOpen },
        { id: 'about', label: t.nav.about, icon: Building2 },
      ],
    },
  ];

  const handleSelectPage = (page: PageId) => {
    navigate(page);
    setMobileMenuOpen(false);
  };

  const activeTitle =
    navGroups.flatMap((g) => g.items).find((item) => item.id === currentPage)?.label ??
    settings.appName;

  if (currentPage === 'landing') {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#070D1A] dark:text-slate-100 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#070D1A]/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 lg:px-8">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={() => handleSelectPage('landing')}
              className="flex items-center gap-2 sm:gap-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md min-w-0 shrink"
            >
              <NexusLogo size={26} />
              <span className="font-display text-xs sm:text-base font-semibold tracking-normal text-slate-900 dark:text-white truncate">
                {settings.appName}
              </span>
            </button>

            {/* Zone 2: 5 concise single-line text links on desktop */}
            <nav
              aria-label="Primary"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              <button
                type="button"
                onClick={() => handleSelectPage('landing')}
                className="text-slate-900 dark:text-white font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {t.nav.landing}
              </button>
              <button
                type="button"
                onClick={() => handleSelectPage('presentation')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                {t.nav.presentation}
              </button>
              <button
                type="button"
                onClick={() => handleSelectPage('features')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                {t.nav.features}
              </button>
              <button
                type="button"
                onClick={() => handleSelectPage('subscriptions')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                {t.nav.subscriptions}
              </button>
              <button
                type="button"
                onClick={() => handleSelectPage('documentation')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                {t.nav.documentation}
              </button>
            </nav>

            {/* Zone 3: Language Switcher + PWA Install + 1 primary CTA + mobile menu toggle */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <PWAInstallButton language={settings.language} compact className="hidden sm:inline-flex" />
              <label className="relative hidden sm:inline-flex items-center">
                <Globe
                  className="pointer-events-none absolute start-2.5 h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
                <select
                  aria-label={t.settings.languageLabel}
                  data-testid="landing-language-select"
                  value={settings.language}
                  onChange={(e) => handleLanguageChange(e.target.value)}
                  className="h-9 max-w-[140px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] ps-8 pe-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeLabel}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => handleSelectPage(user ? 'dashboard' : 'login')}
                className="rounded-md bg-gradient-to-r from-[#2563EB] to-[#7C3AED] px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 whitespace-nowrap shrink-0"
              >
                {user ? t.common.openDashboard : t.nav.login}
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
                className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <nav
              aria-label="Mobile Navigation"
              className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1325] px-4 py-3 space-y-4 max-h-[80vh] overflow-y-auto"
            >
              <div className="flex flex-col gap-2">
                <label className="relative flex items-center">
                  <Globe
                    className="pointer-events-none absolute start-3 h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
                    aria-hidden="true"
                  />
                  <select
                    aria-label={t.settings.languageLabel}
                    data-testid="landing-mobile-language-select"
                    value={settings.language}
                    onChange={(e) => handleLanguageChange(e.target.value)}
                    className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1729] ps-9 pe-3 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.nativeLabel}
                      </option>
                    ))}
                  </select>
                </label>
                <PWAInstallButton language={settings.language} className="w-full justify-center" />
              </div>
              {navGroups.map((group) => (
                <div key={group.label} className="space-y-1">
                  <div className="px-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectPage(item.id)}
                        className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors min-h-[44px] ${
                          currentPage === item.id
                            ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                        {typeof item.badge === 'number' && (
                          <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          )}
        </header>

        <main className="flex-1">{children}</main>
        <OfflineIndicator language={settings.language} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#070D1A] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:start-0 border-e border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0B1325]">
        <div className="flex h-14 items-center gap-2.5 px-5 border-b border-slate-200 dark:border-slate-800/90">
          <button
            type="button"
            onClick={() => handleSelectPage('landing')}
            className="flex items-center gap-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md"
          >
            <NexusLogo size={26} />
            <span className="font-display text-sm font-semibold tracking-normal text-slate-900 dark:text-white truncate max-w-[175px]">
              {settings.appName}
            </span>
          </button>
        </div>

        <nav aria-label="Sidebar Navigation" className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              <div className="px-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                {group.label}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = currentPage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPage(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && (
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          isActive ? 'text-blue-100' : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 dark:border-slate-800/90 px-4 py-3 text-xs space-y-2">
          <label className="flex items-center gap-2">
            <Globe className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <select
              aria-label={t.settings.languageLabel}
              data-testid="sidebar-language-select"
              value={settings.language}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeLabel}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => handleSelectPage('account')}
            className="w-full text-start font-medium text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 truncate transition-colors"
          >
            {workspaceMode === 'account' && user
              ? `${t.common.accountModeLabel}: ${user.fullName}`
              : t.common.demoNoticeShort}
          </button>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {t.company.foundedBy}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:ps-64 flex flex-col min-w-0">
        {/* Top Bar (Strictly 1 row, <= 56px high for <= 15% mobile sticky cap) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#070D1A]/95 px-4 sm:px-6 lg:px-8 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate">
                {settings.appName}
              </span>
              <span className="hidden sm:inline text-slate-400 dark:text-slate-600" aria-hidden="true">
                /
              </span>
              <h2 className="font-display font-semibold text-slate-900 dark:text-white truncate">
                {activeTitle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton language={settings.language} compact className="hidden md:inline-flex" />
            {currentPage !== 'simulator' && (
              <button
                type="button"
                onClick={() => handleSelectPage('simulator')}
                className="inline-flex items-center gap-1.5 sm:gap-2 rounded-md bg-blue-600 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-blue-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 whitespace-nowrap shrink-0"
              >
                <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.common.openSimulator}</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile Drawer Overlay */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-50 flex w-72 max-w-[82vw] flex-col bg-white dark:bg-[#0B1325] border-e border-slate-200 dark:border-slate-800 shadow-xl">
              <div className="flex h-14 items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
                <span className="flex items-center gap-2.5 font-display text-sm font-semibold text-slate-900 dark:text-white">
                  <NexusLogo size={24} />
                  <span>{settings.appName}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav aria-label="Mobile Sidebar" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
                {navGroups.map((group) => (
                  <div key={group.label} className="space-y-1">
                    <div className="px-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                      {group.label}
                    </div>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = currentPage === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectPage(item.id)}
                          className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium min-h-[44px] transition-colors ${
                            isActive
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{item.label}</span>
                          </span>
                          {typeof item.badge === 'number' && (
                            <span
                              className={`font-mono text-xs font-semibold tabular-nums ${
                                isActive ? 'text-blue-100' : 'text-amber-500'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
              <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-3 space-y-2.5">
                <PWAInstallButton language={settings.language} className="w-full justify-center" />
                <label className="flex items-center gap-2">
                  <Globe className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                  <select
                    aria-label={t.settings.languageLabel}
                    data-testid="mobile-language-select"
                    value={settings.language}
                    onChange={(e) => handleLanguageChange(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                  >
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.nativeLabel}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </aside>
          </div>
        )}

        {/* Workspace Content */}
        <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          {publicAppConfig?.maintenanceMode && (
            <div
              role="status"
              className="mb-5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200"
            >
              <strong className="font-semibold">
                {settings.language === 'fr' ? 'Mode maintenance actif :' : 'Maintenance mode active:'}
              </strong>{' '}
              {publicAppConfig.maintenanceMessage ||
                (settings.language === 'fr'
                  ? 'Des opérations de maintenance planifiées sont en cours sur NEXUS AI GATEWAY.'
                  : 'Scheduled maintenance operations are currently underway on NEXUS AI GATEWAY.')}
            </div>
          )}
          {workspaceSyncError && workspaceMode === 'account' && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300"
            >
              {workspaceSyncError}
            </div>
          )}
          {children}
        </main>
        <OfflineIndicator language={settings.language} />
      </div>
    </div>
  );
};
