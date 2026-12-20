import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setInMemorySessionToken } from '../../lib/apiClient';
import type { AuthUser } from '../../types/nexus';
import {
  MF_COPY,
  MF_LANGUAGES,
  formatMoney,
  type MfCurrency,
  type MfLang,
} from '../i18n';

export type MfTheme = 'dark' | 'light' | 'auto';
export type MfTextSize = 'small' | 'normal' | 'large';
export type MfWorkspace = 'client' | 'seller' | 'admin';

export type MfPageId =
  | 'landing'
  | 'login'
  | 'register'
  | 'verify'
  | 'forgot'
  // Client (14 items)
  | 'client-dashboard'
  | 'client-services'
  | 'client-freelancers'
  | 'client-missions'
  | 'client-orders'
  | 'client-favorites'
  | 'client-messages'
  | 'client-payments'
  | 'client-invoices'
  | 'client-claims'
  | 'client-notifications'
  | 'client-profile'
  | 'client-settings'
  | 'client-help'
  // Seller (15 items)
  | 'seller-dashboard'
  | 'seller-services'
  | 'seller-add-service'
  | 'seller-orders'
  | 'seller-missions'
  | 'seller-applications'
  | 'seller-clients'
  | 'seller-messages'
  | 'seller-revenue'
  | 'seller-wallet'
  | 'seller-withdrawals'
  | 'seller-reviews'
  | 'seller-stats'
  | 'seller-promotions'
  | 'seller-settings'
  // Shop & AI
  | 'shop'
  | 'ai-assistant'
  // Admin (21 items)
  | 'admin-overview'
  | 'admin-users'
  | 'admin-clients'
  | 'admin-sellers'
  | 'admin-companies'
  | 'admin-services'
  | 'admin-missions'
  | 'admin-orders'
  | 'admin-products'
  | 'admin-payments'
  | 'admin-withdrawals'
  | 'admin-commissions'
  | 'admin-subscriptions'
  | 'admin-claims'
  | 'admin-reports'
  | 'admin-notifications'
  | 'admin-exports'
  | 'admin-stats'
  | 'admin-settings'
  | 'admin-security'
  | 'admin-audit';

export interface MfPublicSettings {
  platformName: string;
  slogan: string;
  creatorName: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  goldColor: string;
  defaultLanguage: string;
  defaultCurrency: string;
  commissionPct: number;
  minWithdrawalFcfa: number;
  supportEmail: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  tosText: string;
  privacyText: string;
  aiEnabled: boolean;
  aiDailyQuota: number;
  aiMonthlyQuota: number;
  paymentPaypalEnabled: boolean;
  paymentWaveEnabled: boolean;
  paymentOrangeMoneyEnabled: boolean;
  allowPublicRegistration: boolean;
}

export interface MfUserProfile {
  userId: string;
  fullName: string;
  email: string;
  role: 'client' | 'admin';
  firstName: string;
  lastName: string;
  city: string;
  country: string;
  phone: string;
  bio: string;
  avatarData: string;
  isClient: boolean;
  isSeller: boolean;
  isCompany: boolean;
  businessName: string;
  sellerDescription: string;
  skills: string[];
  categories: string[];
  availability: string;
  responseTime: string;
  hourlyRateFcfa: number;
  payoutMethod: string;
  payoutReferenceMasked: string;
  serviceTerms: string;
  profileVisibility: string;
  themePref: MfTheme;
  textSize: MfTextSize;
  preferredLanguage: string;
  preferredCurrency: string;
  timezone: string;
  notifPrefs: Record<string, boolean>;
  privacyConsents: Record<string, boolean>;
  deletionRequestedAt: string | null;
}

const DEFAULT_SETTINGS: MfPublicSettings = {
  platformName: 'MONEYFLOW GLOBAL',
  slogan: 'Your Skills. Your Opportunities. Your Income.',
  creatorName: 'Adama Watt',
  logoUrl: '/icon.svg',
  primaryColor: '#101B35',
  accentColor: '#16C7B2',
  goldColor: '#D9AD57',
  defaultLanguage: 'fr',
  defaultCurrency: 'XOF',
  commissionPct: 10,
  minWithdrawalFcfa: 5000,
  supportEmail: 'support@moneyflowglobal.com',
  maintenanceMode: false,
  maintenanceMessage: '',
  tosText: '',
  privacyText: '',
  aiEnabled: true,
  aiDailyQuota: 15,
  aiMonthlyQuota: 200,
  paymentPaypalEnabled: true,
  paymentWaveEnabled: true,
  paymentOrangeMoneyEnabled: true,
  allowPublicRegistration: true,
};

interface MoneyFlowContextValue {
  user: AuthUser | null;
  profile: MfUserProfile | null;
  settings: MfPublicSettings;
  aiConfigured: boolean;
  loadingAuth: boolean;
  page: MfPageId;
  workspace: MfWorkspace;
  theme: MfTheme;
  textSize: MfTextSize;
  lang: MfLang;
  currency: MfCurrency;
  pendingVerifyEmail: string;
  unreadNotifications: number;
  cartCount: number;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  navigate: (nextPage: MfPageId) => void;
  setWorkspace: (w: MfWorkspace) => void;
  setTheme: (t: MfTheme) => void;
  setTextSize: (s: MfTextSize) => void;
  setLang: (l: MfLang) => void;
  setCurrency: (c: MfCurrency) => void;
  setPendingVerifyEmail: (email: string) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  refreshSession: () => Promise<void>;
  refreshPublicConfig: () => Promise<void>;
  refreshBadges: () => Promise<void>;
  logout: () => Promise<void>;
  t: (key: string) => string;
  fmt: (amountFcfa: number) => string;
}

const MoneyFlowContext = createContext<MoneyFlowContextValue | null>(null);

export const MoneyFlowProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<MfUserProfile | null>(null);
  const [settings, setSettings] = useState<MfPublicSettings>(DEFAULT_SETTINGS);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [page, setPage] = useState<MfPageId>('landing');
  const [workspace, setWorkspace] = useState<MfWorkspace>('client');
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('');
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [cartCount, setCartCount] = useState(0);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const [theme, setThemeState] = useState<MfTheme>(() => {
    const saved = localStorage.getItem('mf_theme');
    return saved === 'light' || saved === 'dark' || saved === 'auto' ? saved : 'dark';
  });
  const [textSize, setTextSizeState] = useState<MfTextSize>(() => {
    const saved = localStorage.getItem('mf_text_size');
    return saved === 'small' || saved === 'large' || saved === 'normal' ? saved : 'normal';
  });
  const [lang, setLangState] = useState<MfLang>(() => {
    const saved = localStorage.getItem('mf_lang');
    return MF_LANGUAGES.some((l) => l.code === saved) ? (saved as MfLang) : 'fr';
  });
  const [currency, setCurrencyState] = useState<MfCurrency>(() => {
    const saved = localStorage.getItem('mf_currency');
    return saved === 'XOF' || saved === 'EUR' || saved === 'USD' || saved === 'GBP' ? saved : 'XOF';
  });

  // Sync theme to documentElement
  useEffect(() => {
    const apply = () => {
      const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldBeDark = theme === 'dark' || (theme === 'auto' && prefersDark);
      document.documentElement.classList.toggle('dark', shouldBeDark);
    };
    apply();
    localStorage.setItem('mf_theme', theme);
    if (theme === 'auto' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.textSize = textSize;
    localStorage.setItem('mf_text_size', textSize);
  }, [textSize]);

  useEffect(() => {
    const meta = MF_LANGUAGES.find((l) => l.code === lang) || MF_LANGUAGES[0];
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.dir;
    localStorage.setItem('mf_lang', lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem('mf_currency', currency);
  }, [currency]);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4200);
  }, []);

  const refreshPublicConfig = useCallback(async () => {
    const res = await apiRequest<{ settings: MfPublicSettings; aiConfigured: boolean }>(
      '/api/mf/public/config'
    );
    if (res.ok && res.data?.settings) {
      setSettings(res.data.settings);
      setAiConfigured(Boolean(res.data.aiConfigured));
    }
  }, []);

  const refreshBadges = useCallback(async () => {
    const [notifRes, cartRes] = await Promise.all([
      apiRequest<{ notifications: Array<{ is_read: number }> }>('/api/mf/notifications'),
      apiRequest<{ items: Array<unknown> }>('/api/mf/cart'),
    ]);
    if (notifRes.ok && notifRes.data?.notifications) {
      setUnreadNotifications(notifRes.data.notifications.filter((n) => Number(n.is_read) === 0).length);
    }
    if (cartRes.ok && cartRes.data?.items) {
      setCartCount(cartRes.data.items.length);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    setLoadingAuth(true);
    try {
      const meRes = await apiRequest<{ user: AuthUser | null }>('/api/auth/me');
      if (meRes.ok && meRes.data?.user) {
        setUser(meRes.data.user);
        const profRes = await apiRequest<{ profile: MfUserProfile }>('/api/mf/profile');
        if (profRes.ok && profRes.data?.profile) {
          setProfile(profRes.data.profile);
        }
        await refreshBadges();
      } else {
        setUser(null);
        setProfile(null);
        setUnreadNotifications(0);
        setCartCount(0);
      }
    } finally {
      setLoadingAuth(false);
    }
  }, [refreshBadges]);

  useEffect(() => {
    refreshPublicConfig();
    refreshSession();
  }, [refreshPublicConfig, refreshSession]);

  const navigate = useCallback((nextPage: MfPageId) => {
    setPage(nextPage);
    if (nextPage.startsWith('seller-')) setWorkspace('seller');
    else if (nextPage.startsWith('admin-')) setWorkspace('admin');
    else if (nextPage.startsWith('client-')) setWorkspace('client');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const setTheme = useCallback((t: MfTheme) => setThemeState(t), []);
  const setTextSize = useCallback((s: MfTextSize) => setTextSizeState(s), []);
  const setLang = useCallback((l: MfLang) => setLangState(l), []);
  const setCurrency = useCallback((c: MfCurrency) => setCurrencyState(c), []);

  const logout = useCallback(async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setInMemorySessionToken(null);
    setUser(null);
    setProfile(null);
    setUnreadNotifications(0);
    setCartCount(0);
    setWorkspace('client');
    setPage('landing');
    showToast('Vous êtes déconnecté.', 'info');
  }, [showToast]);

  const t = useCallback(
    (key: string) => MF_COPY[lang]?.[key] || MF_COPY.fr[key] || key,
    [lang]
  );

  const fmt = useCallback(
    (amountFcfa: number) => formatMoney(amountFcfa, currency, lang),
    [currency, lang]
  );

  return (
    <MoneyFlowContext.Provider
      value={{
        user,
        profile,
        settings,
        aiConfigured,
        loadingAuth,
        page,
        workspace,
        theme,
        textSize,
        lang,
        currency,
        pendingVerifyEmail,
        unreadNotifications,
        cartCount,
        toast,
        navigate,
        setWorkspace,
        setTheme,
        setTextSize,
        setLang,
        setCurrency,
        setPendingVerifyEmail,
        showToast,
        refreshSession,
        refreshPublicConfig,
        refreshBadges,
        logout,
        t,
        fmt,
      }}
    >
      {children}
    </MoneyFlowContext.Provider>
  );
};

export function useMoneyFlow(): MoneyFlowContextValue {
  const ctx = useContext(MoneyFlowContext);
  if (!ctx) throw new Error('useMoneyFlow must be used inside MoneyFlowProvider');
  return ctx;
}
