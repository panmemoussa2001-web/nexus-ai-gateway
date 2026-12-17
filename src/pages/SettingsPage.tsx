import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Building2,
  Check,
  CreditCard,
  Download,
  FileCheck2,
  Globe,
  KeyRound,
  Laptop,
  Lock,
  Mail,
  MessageSquare,
  Plug,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserCircle2,
  Users,
} from 'lucide-react';
import {
  CURRENCY_OPTIONS,
  DATE_FORMAT_OPTIONS,
  formatDateWithLocale,
  formatNumberWithLocale,
  isRtlLanguage,
  SUPPORTED_LANGUAGES,
  TIMEZONE_OPTIONS,
} from '../../shared/i18n';
import { formatMoney } from '../../shared/billing';
import {
  buildInternationalPhone,
  findCountryByCodeOrName,
  getCountriesSorted,
  getDialCodeForCountry,
  getUniqueDialCodeOptions,
  inferDefaultCountryCodeFromTimezone,
  splitPhoneWithDialCode,
} from '../../shared/countries';
import { PasswordInput } from '../components/PasswordInput';
import { getUiCopy } from '../i18n/uiCopy';
import { apiRequest } from '../lib/apiClient';
import { useNexus } from '../state/NexusContext';
import type {
  ActiveSessionInfo,
  AuthUser,
  ClientProfile,
  CurrencyCode,
  DateFormatCode,
  Language,
  LoginHistoryEntry,
  ThemeMode,
} from '../types/nexus';

type SettingsCategoryId =
  | 'account'
  | 'profile'
  | 'locale'
  | 'security'
  | 'sessions'
  | 'preferences'
  | 'privacy';

const SECTOR_OPTIONS = [
  { value: '', fr: 'Sélectionner un secteur', en: 'Select sector' },
  { value: 'pme_commerce', fr: 'PME & Commerce', en: 'SMB & Retail' },
  { value: 'banque_assurance', fr: 'Banque & Assurance', en: 'Banking & Insurance' },
  { value: 'technologie', fr: 'Technologie & SaaS', en: 'Technology & SaaS' },
  { value: 'industrie', fr: 'Industrie & Logistique', en: 'Industry & Logistics' },
  { value: 'sante', fr: 'Santé & Médical', en: 'Healthcare' },
  { value: 'education', fr: 'Éducation & Enseignement', en: 'Education' },
  { value: 'transport', fr: 'Transport & Mobilité', en: 'Transport & Mobility' },
  { value: 'services', fr: 'Services & Conseil', en: 'Services & Consulting' },
  { value: 'ong_institution', fr: 'Organisation internationale', en: 'International Organization' },
];

export const SettingsPage: React.FC = () => {
  const {
    user,
    settings,
    policy,
    workspaceMode,
    switchMode,
    publicAppConfig,
    updateSettings,
    updateLocalePreferences,
    updatePolicy,
    resetDemoData,
    syncAuthenticatedUser,
    listSessions,
    revokeSession,
    navigate,
    t,
  } = useNexus();

  const isFr = settings.language === 'fr';
  const copy = getUiCopy(settings.language);
  const countriesList = getCountriesSorted(settings.language);
  const dialCodeOptions = getUniqueDialCodeOptions(settings.language);
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>(
    user ? 'account' : 'locale'
  );

  // Category 6: Preferences state
  const [appName, setAppName] = useState(settings.appName);
  const [theme, setTheme] = useState<ThemeMode>(settings.theme);
  const [quickCeiling, setQuickCeiling] = useState(String(policy.maxTransactionAmount));
  const [savedFlag, setSavedFlag] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  // Category 3: International Locale state
  const [language, setLanguage] = useState<Language>(settings.language);
  const [timezone, setTimezone] = useState<string>(settings.timezone ?? 'Africa/Dakar');
  const [dateFormat, setDateFormat] = useState<DateFormatCode>(
    settings.dateFormat ?? 'DD/MM/YYYY'
  );
  const [currency, setCurrency] = useState<CurrencyCode>(settings.currency ?? 'XOF');

  // Category 2: Profile state
  const [profile, setProfile] = useState<ClientProfile | null>(null);
  const [profFullName, setProfFullName] = useState('');
  const [profOrg, setProfOrg] = useState('');
  const [profDialCode, setProfDialCode] = useState(() =>
    getDialCodeForCountry(inferDefaultCountryCodeFromTimezone(settings.timezone))
  );
  const [profPhone, setProfPhone] = useState('');
  const [profCountry, setProfCountry] = useState(() =>
    inferDefaultCountryCodeFromTimezone(settings.timezone)
  );
  const [profSector, setProfSector] = useState('');
  const [profAvatar, setProfAvatar] = useState('');
  const [profSecAlerts, setProfSecAlerts] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);

  // Verified Email Change
  const [newEmail, setNewEmail] = useState('');
  const [emailChangePassword, setEmailChangePassword] = useState('');
  const [emailChangeCode, setEmailChangeCode] = useState('');
  const [emailChangePending, setEmailChangePending] = useState<string | null>(null);

  // Category 4 & 5: Password & Sessions state
  const [curPassword, setCurPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOthersOnPw, setRevokeOthersOnPw] = useState(true);
  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);

  // Category 7: Privacy & Deletion
  const [delPassword, setDelPassword] = useState('');
  const [delReason, setDelReason] = useState('');
  const [delRequestedAt, setDelRequestedAt] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAppName(settings.appName);
    setLanguage(settings.language);
    setTimezone(settings.timezone ?? 'Africa/Dakar');
    setDateFormat(settings.dateFormat ?? 'DD/MM/YYYY');
    setCurrency(settings.currency ?? 'XOF');
    setTheme(settings.theme);
    setQuickCeiling(String(policy.maxTransactionAmount));
  }, [
    workspaceMode,
    settings.appName,
    settings.language,
    settings.timezone,
    settings.dateFormat,
    settings.currency,
    settings.theme,
    policy.maxTransactionAmount,
  ]);

  const loadClientAccountData = useCallback(async () => {
    if (!user) return;
    setProfileLoading(true);
    const [profRes, sessRes, histRes] = await Promise.all([
      apiRequest<{ profile?: ClientProfile }>('/api/account/profile', {
        method: 'GET',
        lang: settings.language,
      }),
      listSessions(),
      apiRequest<{ entries?: LoginHistoryEntry[] }>('/api/account/login-history', {
        method: 'GET',
        lang: settings.language,
      }),
    ]);
    setProfileLoading(false);

    if (profRes.ok && profRes.data?.profile) {
      const p = profRes.data.profile;
      const matchedCountry = findCountryByCodeOrName(p.country);
      const resolvedCountryCode =
        matchedCountry?.code ?? inferDefaultCountryCodeFromTimezone(p.timezone || settings.timezone);
      const phoneParts = splitPhoneWithDialCode(
        p.phone || '',
        getDialCodeForCountry(resolvedCountryCode)
      );
      setProfile(p);
      setProfFullName(p.fullName);
      setProfOrg(p.organization || '');
      setProfCountry(resolvedCountryCode);
      setProfDialCode(phoneParts.dialCode);
      setProfPhone(phoneParts.nationalNumber);
      setProfSector(p.sector || '');
      setProfAvatar(p.avatarData || '');
      setProfSecAlerts(p.securityNotificationsEnabled);
      setEmailChangePending(p.pendingEmail);
      setDelRequestedAt(p.deletionRequestedAt);
      if (p.preferredLanguage) setLanguage(p.preferredLanguage);
      if (p.timezone) setTimezone(p.timezone);
      if (p.dateFormat) setDateFormat(p.dateFormat);
      if (p.preferredCurrency) setCurrency(p.preferredCurrency);
    }
    if (sessRes.ok && sessRes.sessions) {
      setSessions(sessRes.sessions);
    }
    if (histRes.ok && histRes.data?.entries) {
      setLoginHistory(histRes.data.entries);
    }
  }, [user, settings.language, listSessions]);

  useEffect(() => {
    if (user) {
      void loadClientAccountData();
    }
  }, [user, loadClientAccountData]);

  const formatLocaleTime = (iso: string | null | undefined) =>
    formatDateWithLocale(iso, {
      language: settings.language,
      timezone: settings.timezone ?? 'Africa/Dakar',
      dateFormat: settings.dateFormat ?? 'DD/MM/YYYY',
      includeTime: true,
    });

  const handleSaveLocale = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    await updateLocalePreferences({
      language,
      timezone,
      dateFormat,
      currency,
    });
    setBusy(false);
    setFeedback({
      type: 'ok',
      text: t.common.saved,
    });
  };

  const handleLanguageImmediate = (nextLang: Language) => {
    setLanguage(nextLang);
    void updateLocalePreferences({ language: nextLang });
  };

  const handleCurrencyImmediate = (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
    void updateLocalePreferences({ currency: nextCurrency });
  };

  const handleSavePreferences = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = appName.trim() || 'NEXUS AI GATEWAY';
    const parsedCeiling = Number(quickCeiling);
    const validCeiling =
      !Number.isNaN(parsedCeiling) && parsedCeiling >= 0
        ? parsedCeiling
        : policy.maxTransactionAmount;

    updateSettings({ appName: cleanedName, theme });
    if (validCeiling !== policy.maxTransactionAmount) {
      updatePolicy({ ...policy, maxTransactionAmount: validCeiling });
    }
    setAppName(cleanedName);
    setQuickCeiling(String(validCeiling));
    setSavedFlag(true);
    setResetDone(false);
  };

  const handleThemeImmediate = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    updateSettings({ theme: nextTheme });
    setSavedFlag(false);
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    resetDemoData();
    setAppName('NEXUS AI GATEWAY');
    setLanguage('fr');
    setTimezone('Africa/Dakar');
    setDateFormat('DD/MM/YYYY');
    setCurrency('XOF');
    setTheme('dark');
    setQuickCeiling('5000');
    setConfirmReset(false);
    setResetDone(true);
    setSavedFlag(false);
  };

  const handleAvatarFile = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setFeedback({
        type: 'err',
        text: isFr ? 'Format accepté : PNG, JPEG ou WEBP.' : 'Accepted formats: PNG, JPEG or WEBP.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxSide = 160;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/webp', 0.85);
        setProfAvatar(compressed);
        setFeedback({
          type: 'ok',
          text: isFr
            ? 'Aperçu prêt — cliquez sur « Enregistrer le profil » pour sauvegarder.'
            : 'Preview ready — click Save Profile to persist.',
        });
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    const matchedCountry = findCountryByCodeOrName(profCountry);
    const combinedPhone = buildInternationalPhone(profDialCode, profPhone) ?? '';
    const res = await apiRequest<{ profile?: ClientProfile; user?: AuthUser }>(
      '/api/account/profile',
      {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: profFullName,
          organization: profOrg,
          phone: combinedPhone,
          country: matchedCountry?.nameEn || profCountry,
          sector: profSector,
          avatarData: profAvatar,
          securityNotificationsEnabled: profSecAlerts,
        }),
        lang: settings.language,
      }
    );
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Profile update failed.' });
      return;
    }
    if (res.data?.profile) setProfile(res.data.profile);
    if (res.data?.user) syncAuthenticatedUser(res.data.user);
    setFeedback({
      type: 'ok',
      text: isFr ? 'Profil et organisation enregistrés.' : 'Profile & organization saved.',
    });
  };

  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest<{
      pendingEmail?: string;
      emailDelivery?: 'resend' | 'brevo' | 'none';
    }>('/api/account/email-change/request', {
      method: 'POST',
      body: JSON.stringify({ newEmail, currentPassword: emailChangePassword }),
      lang: settings.language,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Unable to request email change.' });
      return;
    }
    setEmailChangePending(res.data?.pendingEmail ?? newEmail);
    setEmailChangePassword('');
    setFeedback({
      type: 'ok',
      text: isFr
        ? `Un code de confirmation à 6 chiffres a été envoyé à ${res.data?.pendingEmail}.`
        : `A 6-digit confirmation code was sent to ${res.data?.pendingEmail}.`,
    });
  };

  const handleConfirmEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest<{ profile?: ClientProfile; user?: AuthUser }>(
      '/api/account/email-change/confirm',
      {
        method: 'POST',
        body: JSON.stringify({ code: emailChangeCode }),
        lang: settings.language,
      }
    );
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Invalid code.' });
      return;
    }
    if (res.data?.profile) setProfile(res.data.profile);
    if (res.data?.user) syncAuthenticatedUser(res.data.user);
    setEmailChangePending(null);
    setEmailChangeCode('');
    setNewEmail('');
    setFeedback({
      type: 'ok',
      text: isFr ? 'Nouvelle adresse e-mail vérifiée et activée.' : 'New email address verified and active.',
    });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPassword !== confirmNewPassword) {
      setFeedback({ type: 'err', text: t.account.errPasswordMismatch });
      return;
    }
    setBusy(true);
    const res = await apiRequest<{ revokedOtherSessions?: number }>('/api/account/password', {
      method: 'POST',
      body: JSON.stringify({
        currentPassword: curPassword,
        newPassword,
        confirmPassword: confirmNewPassword,
        revokeOthers: revokeOthersOnPw,
      }),
      lang: settings.language,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Password update failed.' });
      return;
    }
    setCurPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setFeedback({
      type: 'ok',
      text: isFr
        ? `Mot de passe mis à jour (${res.data?.revokedOtherSessions ?? 0} autre(s) session(s) révoquée(s)).`
        : `Password updated (${res.data?.revokedOtherSessions ?? 0} other session(s) revoked).`,
    });
    await loadClientAccountData();
  };

  const handleDownloadJsonExport = async () => {
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest<{ exportData?: unknown }>('/api/account/export', {
      method: 'GET',
      lang: settings.language,
    });
    setBusy(false);
    if (!res.ok || !res.data?.exportData) {
      setFeedback({ type: 'err', text: res.error ?? 'Export failed.' });
      return;
    }
    const blob = new Blob([JSON.stringify(res.data.exportData, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `nexus-export-${user?.id || 'account'}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setFeedback({
      type: 'ok',
      text: isFr ? 'Export JSON téléchargé.' : 'JSON data export downloaded.',
    });
  };

  const handleDeletionRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    const res = await apiRequest<{ requestedAt?: string }>('/api/account/deletion-request', {
      method: 'POST',
      body: JSON.stringify({ currentPassword: delPassword, reason: delReason }),
      lang: settings.language,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Request failed.' });
      return;
    }
    setDelRequestedAt(res.data?.requestedAt ?? new Date().toISOString());
    setDelPassword('');
    setFeedback({
      type: 'ok',
      text: isFr
        ? 'Demande de suppression enregistrée pour traitement de conformité. Aucun historique n’est effacé brutalement.'
        : 'Deletion request recorded for compliance review.',
    });
  };

  const shortcutLinks = [
    { page: 'subscriptions' as const, label: t.nav.subscriptions, icon: Sparkles },
    { page: 'billing' as const, label: t.nav.billing, icon: CreditCard },
    { page: 'organizations' as const, label: t.nav.organizations, icon: Users },
    { page: 'agents' as const, label: t.nav.agents, icon: Bot },
    { page: 'integrations' as const, label: t.nav.integrations, icon: Plug },
    { page: 'messaging' as const, label: t.nav.messaging, icon: MessageSquare },
  ];

  const categories: Array<{
    id: SettingsCategoryId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    requiresAuth?: boolean;
  }> = [
    { id: 'account', label: t.settings.catAccount, icon: UserCheck },
    { id: 'profile', label: t.settings.catProfile, icon: Building2, requiresAuth: true },
    { id: 'locale', label: t.settings.catLocale, icon: Globe },
    { id: 'security', label: t.settings.catSecurity, icon: KeyRound, requiresAuth: true },
    { id: 'sessions', label: t.settings.catSessions, icon: Laptop, requiresAuth: true },
    { id: 'preferences', label: t.settings.catPreferences, icon: Sliders },
    { id: 'privacy', label: t.settings.catPrivacy, icon: FileCheck2, requiresAuth: true },
  ];

  const renderAuthGateCard = () => (
    <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 space-y-4">
      <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-white">
        <Lock className="h-4 w-4 text-blue-500 shrink-0" aria-hidden="true" />
        <span>
          {isFr
            ? 'Connectez-vous à votre compte client NEXUS pour accéder à cette catégorie'
            : 'Sign in to your NEXUS client account to manage this settings category'}
        </span>
      </div>
      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
        {isFr
          ? 'Votre profil, votre mot de passe, vos sessions actives et vos exports RGPD sont stockés dans la base sécurisée du serveur.'
          : 'Your profile, password, active sessions, and GDPR data exports are stored securely in the persistent backend database.'}
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('login')}
          className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
        >
          <UserCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>{t.common.signIn}</span>
        </button>
        <button
          type="button"
          onClick={() => navigate('register')}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <span>{t.common.createAccount}</span>
        </button>
      </div>
    </section>
  );

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t.settings.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.settings.subtitle}
          </p>
        </div>

        {!user && (
          <button
            type="button"
            onClick={() => navigate('login')}
            className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 self-start sm:self-auto"
          >
            <UserCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{t.common.signIn}</span>
          </button>
        )}
      </div>

      {/* Quick Navigation Shortcuts */}
      <section className="flex flex-wrap gap-2">
        {shortcutLinks.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.page}
              type="button"
              onClick={() => navigate(item.page)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] px-3 py-2 text-start text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors whitespace-nowrap"
            >
              <Icon className="h-3.5 w-3.5 text-blue-500 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </section>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-xs sm:text-sm ${
            feedback.type === 'err'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* 7-Category Layout: Left Rail on Desktop, Scrollable Category List on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <nav
          aria-label={t.settings.title}
          data-testid="settings-categories-nav"
          className="lg:col-span-4 flex lg:flex-col gap-1.5 overflow-x-auto pb-2 lg:pb-0"
        >
          {categories.map((cat, idx) => {
            const Icon = cat.icon;
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`settings-cat-${cat.id}`}
                onClick={() => {
                  setActiveCategory(cat.id);
                  setFeedback(null);
                }}
                className={`flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2.5 text-start text-xs font-semibold transition-colors whitespace-nowrap lg:whitespace-normal shrink-0 lg:w-full min-h-[42px] ${
                  isActive
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0 leading-snug">
                  <span className="font-mono text-[10px] opacity-75 shrink-0">0{idx + 1}</span>
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{cat.label}</span>
                </span>
                {cat.requiresAuth && !user && (
                  <Lock className="h-3 w-3 opacity-60 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="lg:col-span-8 space-y-6 min-w-0">
          {/* ==================== 1. ACCOUNT & IDENTITY ==================== */}
          {activeCategory === 'account' && (
            <div className="space-y-6">
              {user ? (
                <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-12 w-12 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#070D1A] overflow-hidden flex items-center justify-center shrink-0">
                        {profAvatar ? (
                          <img
                            src={profAvatar}
                            alt={user.fullName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="font-display text-base font-bold text-blue-600 dark:text-blue-400">
                            {user.fullName.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                          {user.fullName}
                        </h2>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                          {user.email}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-2.5 py-1 text-xs font-semibold ${
                          user.emailVerified
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {user.emailVerified
                          ? t.account.emailVerifiedBadge
                          : t.account.emailUnverifiedBadge}
                      </span>
                      <span className="rounded border border-blue-500/40 bg-blue-500/10 px-2.5 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {user.role === 'admin' ? t.account.roleAdmin : t.account.roleClient}
                      </span>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3.5">
                      <dt className="text-slate-500 dark:text-slate-400 text-xs">
                        {t.account.accountIdLabel}
                      </dt>
                      <dd className="mt-1 font-mono font-semibold text-slate-900 dark:text-white truncate">
                        {user.id}
                      </dd>
                    </div>
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3.5">
                      <dt className="text-slate-500 dark:text-slate-400 text-xs">
                        {t.account.memberSinceLabel}
                      </dt>
                      <dd className="mt-1 font-mono font-semibold text-slate-900 dark:text-white">
                        {formatLocaleTime(user.createdAt)}
                      </dd>
                    </div>
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3.5">
                      <dt className="text-slate-500 dark:text-slate-400 text-xs">
                        {t.account.organizationLabel}
                      </dt>
                      <dd className="mt-1 font-semibold text-slate-900 dark:text-white truncate">
                        {user.organization || '—'}
                      </dd>
                    </div>
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3.5">
                      <dt className="text-slate-500 dark:text-slate-400 text-xs">
                        {t.account.activeModeLabel}
                      </dt>
                      <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                        {workspaceMode === 'account'
                          ? t.common.accountModeLabel
                          : t.common.demoModeLabel}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap gap-3 pt-1">
                    {workspaceMode !== 'account' ? (
                      <button
                        type="button"
                        onClick={() => switchMode('account')}
                        className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                      >
                        {t.account.usePersonalBtn}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => switchMode('demo')}
                        className="rounded-md border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {t.account.useDemoBtn}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('account')}
                      className="rounded-md border border-blue-500/40 bg-blue-500/10 px-4 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
                    >
                      {t.nav.account}
                    </button>
                  </div>
                </section>
              ) : (
                renderAuthGateCard()
              )}
            </div>
          )}

          {/* ==================== 2. PROFILE & ORGANIZATION ==================== */}
          {activeCategory === 'profile' &&
            (user ? (
              <div className="space-y-6">
                <form
                  onSubmit={handleSaveProfile}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
                    <div className="h-16 w-16 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#070D1A] overflow-hidden flex items-center justify-center shrink-0">
                      {profAvatar ? (
                        <img
                          src={profAvatar}
                          alt={profFullName || user.fullName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="font-display text-lg font-bold text-blue-600 dark:text-blue-400">
                          {(profFullName || user.fullName || 'N').slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1.5 flex-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {isFr ? 'Photo ou logo de profil' : 'Profile Photo or Logo'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isFr ? 'Choisir une image' : 'Upload Image'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => handleAvatarFile(e.target.files?.[0])}
                            className="sr-only"
                          />
                        </label>
                        {profAvatar && (
                          <button
                            type="button"
                            onClick={() => setProfAvatar('')}
                            className="rounded-md border border-rose-500/40 px-2.5 py-1.5 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                          >
                            {isFr ? 'Retirer' : 'Remove'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {profileLoading ? (
                    <p className="text-xs text-slate-500">
                      {isFr ? 'Chargement du profil...' : 'Loading profile...'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="prof-fullname"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          {t.account.fullNameLabel}
                        </label>
                        <input
                          id="prof-fullname"
                          type="text"
                          value={profFullName}
                          onChange={(e) => setProfFullName(e.target.value)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="prof-org"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          {t.account.organizationLabel}
                        </label>
                        <input
                          id="prof-org"
                          type="text"
                          value={profOrg}
                          onChange={(e) => setProfOrg(e.target.value)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="prof-phone"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          {copy.phoneNumberLabel}
                        </label>
                        <div className="flex gap-2" dir="ltr">
                          <select
                            aria-label={copy.dialCodeLabel}
                            value={profDialCode}
                            onChange={(e) => setProfDialCode(e.target.value)}
                            className="w-32 shrink-0 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2 py-2 font-mono text-xs text-slate-900 dark:text-white"
                          >
                            {dialCodeOptions.map((opt) => (
                              <option key={`${opt.dialCode}-${opt.countryCode}`} value={opt.dialCode}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <input
                            id="prof-phone"
                            type="tel"
                            dir="ltr"
                            value={profPhone}
                            onChange={(e) => setProfPhone(e.target.value)}
                            placeholder={copy.phonePlaceholder}
                            className="w-full min-w-0 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="prof-country"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          {copy.countryLabel}
                        </label>
                        <select
                          id="prof-country"
                          value={profCountry}
                          onChange={(e) => {
                            const nextCode = e.target.value;
                            setProfCountry(nextCode);
                            setProfDialCode(getDialCodeForCountry(nextCode));
                          }}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
                        >
                          {countriesList.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.localizedName} ({c.dialCode})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="prof-sector"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          {isFr ? 'Secteur d’activité' : 'Industry Sector'}
                        </label>
                        <select
                          id="prof-sector"
                          value={profSector}
                          onChange={(e) => setProfSector(e.target.value)}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
                        >
                          {SECTOR_OPTIONS.map((s) => (
                            <option key={s.value} value={s.value}>
                              {isFr ? s.fr : s.en}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>{t.account.saveProfileBtn}</span>
                  </button>
                </form>

                {/* Verified Email Change */}
                <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Mail className="h-4 w-4 text-blue-500" aria-hidden="true" />
                    <span>
                      {isFr
                        ? `Modifier l’adresse e-mail (actuelle : ${profile?.email || user.email})`
                        : `Change Email Address (current: ${profile?.email || user.email})`}
                    </span>
                  </div>

                  <form
                    onSubmit={handleRequestEmailChange}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    <div>
                      <label
                        htmlFor="change-email-new"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        {isFr ? 'Nouvelle adresse e-mail' : 'New Email Address'}
                      </label>
                      <input
                        id="change-email-new"
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="nouveau@entreprise.com"
                        className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="change-email-pw"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        {isFr ? 'Mot de passe actuel' : 'Current Password'}
                      </label>
                      <PasswordInput
                        id="change-email-pw"
                        value={emailChangePassword}
                        onChange={setEmailChangePassword}
                        language={settings.language}
                        required
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-md border border-blue-500/40 bg-blue-500/10 px-4 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
                      >
                        {isFr ? 'Envoyer le code de confirmation' : 'Send Confirmation Code'}
                      </button>
                    </div>
                  </form>

                  {emailChangePending && (
                    <form
                      onSubmit={handleConfirmEmailChange}
                      className="rounded-md border border-blue-500/30 bg-blue-500/10 p-4 space-y-3"
                    >
                      <p className="text-xs text-slate-700 dark:text-slate-200">
                        {isFr
                          ? `En attente de confirmation pour : ${emailChangePending}`
                          : `Pending confirmation for: ${emailChangePending}`}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={emailChangeCode}
                          onChange={(e) => setEmailChangeCode(e.target.value)}
                          placeholder="123456"
                          className="w-40 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#070D1A] px-3 py-2 font-mono text-sm tracking-widest"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                        >
                          {isFr ? 'Confirmer le nouvel e-mail' : 'Confirm New Email'}
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>
            ) : (
              renderAuthGateCard()
            ))}

          {/* ==================== 3. LANGUAGE & REGIONAL LOCALE ==================== */}
          {activeCategory === 'locale' && (
            <form
              onSubmit={handleSaveLocale}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <span className="inline-flex items-center gap-2">
                  <Globe className="h-4 w-4 text-blue-500" aria-hidden="true" />
                  <span>{t.settings.catLocale}</span>
                </span>
                {isRtlLanguage(language) && (
                  <span className="rounded border border-blue-500/40 bg-blue-500/10 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                    {copy.rtlActiveBadge}
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400">
                {copy.accountLanguageSavedHint}
              </p>

              {isRtlLanguage(language) && (
                <div
                  role="status"
                  className="rounded-md border border-blue-500/30 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-800 dark:text-blue-200"
                >
                  {t.settings.rtlNotice}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="locale-language"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.settings.languageLabel}
                  </label>
                  <select
                    id="locale-language"
                    value={language}
                    onChange={(e) => handleLanguageImmediate(e.target.value as Language)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
                  >
                    {SUPPORTED_LANGUAGES.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.nativeLabel} — {item.englishLabel}
                        {item.dir === 'rtl' ? ' (RTL)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="locale-currency"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.settings.currencyLabel}
                  </label>
                  <select
                    id="locale-currency"
                    value={currency}
                    onChange={(e) => handleCurrencyImmediate(e.target.value as CurrencyCode)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
                  >
                    {CURRENCY_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="locale-timezone"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.settings.timezoneLabel}
                  </label>
                  <select
                    id="locale-timezone"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-xs sm:text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="locale-dateformat"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.settings.dateFormatLabel}
                  </label>
                  <select
                    id="locale-dateformat"
                    value={dateFormat}
                    onChange={(e) => setDateFormat(e.target.value as DateFormatCode)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
                  >
                    {DATE_FORMAT_OPTIONS.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                data-testid="locale-live-preview"
                className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-2 text-xs"
              >
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  {copy.liveFormatPreviewTitle} ({timezone})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] px-3 py-2">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {copy.liveFormatDateLabel}
                    </div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {formatDateWithLocale(new Date(), {
                        language,
                        timezone,
                        dateFormat,
                        includeTime: true,
                      })}
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] px-3 py-2">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {copy.liveFormatNumberLabel}
                    </div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {formatNumberWithLocale(12500.5, language)}
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] px-3 py-2">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {copy.liveFormatCurrencyLabel}
                    </div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {formatMoney(5000, currency, language)} / {formatMoney(10000, currency, language)}
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
              >
                <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.common.save}</span>
              </button>
            </form>
          )}

          {/* ==================== 4. SECURITY & PASSWORD ==================== */}
          {activeCategory === 'security' &&
            (user ? (
              <form
                onSubmit={handleChangePassword}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <KeyRound className="h-4 w-4 text-blue-500" aria-hidden="true" />
                  <span>{isFr ? 'Changer mon mot de passe' : 'Change Password'}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="sec-cur-pw"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {isFr ? 'Mot de passe actuel' : 'Current Password'}
                    </label>
                    <PasswordInput
                      id="sec-cur-pw"
                      value={curPassword}
                      onChange={setCurPassword}
                      autoComplete="current-password"
                      language={settings.language}
                      required
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sec-new-pw"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t.account.newPasswordLabel}
                    </label>
                    <PasswordInput
                      id="sec-new-pw"
                      value={newPassword}
                      onChange={setNewPassword}
                      autoComplete="new-password"
                      showStrength
                      language={settings.language}
                      required
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sec-confirm-pw"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t.account.confirmPasswordLabel}
                    </label>
                    <PasswordInput
                      id="sec-confirm-pw"
                      value={confirmNewPassword}
                      onChange={setConfirmNewPassword}
                      autoComplete="new-password"
                      language={settings.language}
                      required
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={revokeOthersOnPw}
                    onChange={(e) => setRevokeOthersOnPw(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600"
                  />
                  <span>
                    {isFr
                      ? 'Déconnecter automatiquement tous les autres appareils après mise à jour'
                      : 'Automatically sign out all other devices after update'}
                  </span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profSecAlerts}
                      onChange={async (e) => {
                        const nextVal = e.target.checked;
                        setProfSecAlerts(nextVal);
                        await apiRequest('/api/account/profile', {
                          method: 'PATCH',
                          body: JSON.stringify({ securityNotificationsEnabled: nextVal }),
                          lang: settings.language,
                        });
                      }}
                      className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600"
                    />
                    <span>
                      {isFr
                        ? 'Recevoir les alertes de sécurité du compte'
                        : 'Enable account security alerts'}
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                  >
                    {isFr ? 'Mettre à jour le mot de passe' : 'Update Password'}
                  </button>
                </div>
              </form>
            ) : (
              renderAuthGateCard()
            ))}

          {/* ==================== 5. SESSIONS & LOGIN HISTORY ==================== */}
          {activeCategory === 'sessions' &&
            (user ? (
              <div className="space-y-6">
                <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                      <Laptop className="h-4 w-4 text-blue-500" aria-hidden="true" />
                      <span>{t.account.sessionsTitle}</span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const res = await apiRequest<{ revokedCount?: number }>(
                          '/api/account/sessions/revoke-others',
                          { method: 'POST', lang: settings.language }
                        );
                        if (res.ok) {
                          setFeedback({
                            type: 'ok',
                            text: isFr
                              ? `${res.data?.revokedCount ?? 0} autre(s) appareil(s) déconnecté(s).`
                              : `${res.data?.revokedCount ?? 0} other device(s) signed out.`,
                          });
                          await loadClientAccountData();
                        }
                      }}
                      className="rounded-md border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      {isFr ? 'Déconnecter tous les autres appareils' : 'Sign out all other devices'}
                    </button>
                  </div>

                  {sessions.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {isFr ? 'Aucune session active détectée.' : 'No active sessions.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {sessions.map((s) => (
                        <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {s.deviceLabel}{' '}
                              {s.isCurrent && (
                                <span className="ms-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-600 dark:text-emerald-400">
                                  {t.account.currentDeviceBadge}
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 truncate">
                              {s.id} · {formatLocaleTime(s.lastSeenAt)}
                            </div>
                          </div>
                          {!s.isCurrent && (
                            <button
                              type="button"
                              onClick={async () => {
                                await revokeSession(s.id);
                                await loadClientAccountData();
                              }}
                              className="rounded border border-rose-500/40 px-2.5 py-1 text-rose-600 dark:text-rose-400 shrink-0"
                            >
                              {t.account.revokeSessionBtn}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <ShieldCheck className="h-4 w-4 text-blue-500" aria-hidden="true" />
                    <span>{isFr ? 'Historique des connexions récentes' : 'Recent Login History'}</span>
                  </div>
                  {loginHistory.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isFr
                        ? 'Aucune tentative de connexion enregistrée depuis l’activation de l’historique.'
                        : 'No login attempts recorded yet.'}
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-xs">
                        <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <tr>
                            <th className="py-2 pe-3 text-start">{isFr ? 'Date' : 'Date'}</th>
                            <th className="py-2 pe-3 text-start">{isFr ? 'Appareil' : 'Device'}</th>
                            <th className="py-2 pe-3 text-start">{isFr ? 'IP masquée' : 'Masked IP'}</th>
                            <th className="py-2 text-start">{isFr ? 'Résultat' : 'Result'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {loginHistory.map((item) => (
                            <tr key={item.id}>
                              <td className="py-2 pe-3 font-mono whitespace-nowrap tabular-nums">
                                {formatLocaleTime(item.createdAt)}
                              </td>
                              <td className="py-2 pe-3">{item.deviceLabel}</td>
                              <td className="py-2 pe-3 font-mono text-slate-500">{item.ipMasked}</td>
                              <td className="py-2">
                                <span
                                  className={`font-semibold ${
                                    item.success
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {item.success
                                    ? isFr
                                      ? 'Réussie'
                                      : 'Success'
                                    : `${isFr ? 'Échec' : 'Failed'} (${item.failureReason || 'AUTH'})`}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            ) : (
              renderAuthGateCard()
            ))}

          {/* ==================== 6. INTERFACE & GOVERNANCE PREFERENCES ==================== */}
          {activeCategory === 'preferences' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSavePreferences}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-5"
              >
                <div>
                  <label
                    htmlFor="settings-app-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.settings.appNameLabel}
                  </label>
                  <input
                    id="settings-app-name"
                    type="text"
                    value={appName}
                    onChange={(e) => {
                      setAppName(e.target.value);
                      setSavedFlag(false);
                    }}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-theme"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t.settings.themeLabel}
                    </label>
                    <select
                      id="settings-theme"
                      value={theme}
                      onChange={(e) => handleThemeImmediate(e.target.value as ThemeMode)}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="dark">{t.settings.themeDark}</option>
                      <option value="light">{t.settings.themeLight}</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="settings-ceiling"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t.settings.policyQuickLabel}
                    </label>
                    <input
                      id="settings-ceiling"
                      type="number"
                      min="0"
                      step="100"
                      value={quickCeiling}
                      onChange={(e) => {
                        setQuickCeiling(e.target.value);
                        setSavedFlag(false);
                      }}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
                  >
                    <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.settings.saveSettings}</span>
                  </button>

                  {savedFlag && (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>{t.common.saved}</span>
                    </span>
                  )}
                </div>
              </form>

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400">
                    <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.settings.companySectionTitle}</span>
                  </div>
                  <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-500 dark:text-slate-400">{t.settings.companyNameLabel}</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">{t.company.name}</dd>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-500 dark:text-slate-400">{t.settings.productNameLabel}</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">{t.company.product}</dd>
                    </div>
                  </dl>
                </section>

                <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400">
                      <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t.settings.founderSectionTitle}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('about')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.nav.about}
                    </button>
                  </div>
                  <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-500 dark:text-slate-400">{t.settings.founderNameLabel}</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white">{t.company.founderName}</dd>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-500 dark:text-slate-400">{t.settings.founderPositionLabel}</dt>
                      <dd className="font-medium text-slate-900 dark:text-white text-end">
                        {t.company.founderRole}
                      </dd>
                    </div>
                  </dl>
                </section>
              </div>

              <section className="rounded-lg border border-rose-500/30 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-3">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {t.settings.resetSectionTitle}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {t.settings.resetSectionBody}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleReset}
                    className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                      confirmReset
                        ? 'bg-rose-600 text-white hover:bg-rose-500'
                        : 'border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
                    }`}
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{confirmReset ? t.settings.resetConfirmBtn : t.settings.resetBtn}</span>
                  </button>

                  {confirmReset && (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded-md border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {t.common.cancel}
                    </button>
                  )}

                  {resetDone && (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>{t.settings.resetDone}</span>
                    </span>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* ==================== 7. TERMS, PRIVACY & DATA ==================== */}
          {activeCategory === 'privacy' &&
            (user ? (
              <div className="space-y-6">
                <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {t.settings.catPrivacy}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {publicAppConfig?.tosNotice ||
                      'Gouvernance déterministe NEXUS AI GATEWAY — Adama Watt.'}{' '}
                    {publicAppConfig?.privacyNotice ||
                      'Chiffrement PBKDF2 / AES-GCM et isolation stricte multi-tenant.'}
                  </p>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {isFr ? 'Acceptation des CGU :' : 'Terms accepted:'}{' '}
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {profile?.termsAccepted
                        ? `${isFr ? 'Oui' : 'Yes'} (${formatLocaleTime(profile.termsAcceptedAt)})`
                        : isFr
                          ? 'Non enregistrée'
                          : 'Not recorded'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void handleDownloadJsonExport();
                    }}
                    className="inline-flex items-center gap-2 rounded-md border border-blue-500/40 bg-blue-500/10 px-4 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isFr
                        ? 'Télécharger toutes mes données (JSON)'
                        : 'Download My Data Export (JSON)'}
                    </span>
                  </button>
                </section>

                <section className="rounded-lg border border-rose-500/30 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-rose-600 dark:text-rose-400">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isFr ? 'Demander la suppression de mon compte' : 'Request Account Deletion'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {isFr
                      ? 'Pour protéger les journaux d’audit et la conformité financière, la suppression est traitée manuellement sans effacement brutal.'
                      : 'To protect financial and audit compliance, account deletion requests are logged for controlled review without abrupt destructive deletion.'}
                  </p>
                  {delRequestedAt && (
                    <div className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                      {isFr
                        ? `Demande enregistrée le ${formatLocaleTime(delRequestedAt)}`
                        : `Deletion request logged on ${formatLocaleTime(delRequestedAt)}`}
                    </div>
                  )}
                  <form onSubmit={handleDeletionRequest} className="space-y-3 max-w-md">
                    <PasswordInput
                      value={delPassword}
                      onChange={setDelPassword}
                      placeholder={
                        isFr ? 'Confirmez avec votre mot de passe' : 'Confirm with current password'
                      }
                      language={settings.language}
                      required
                    />
                    <input
                      type="text"
                      value={delReason}
                      onChange={(e) => setDelReason(e.target.value)}
                      placeholder={isFr ? 'Motif (optionnel)' : 'Reason (optional)'}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-md bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
                    >
                      {isFr ? 'Envoyer la demande de suppression' : 'Submit Deletion Request'}
                    </button>
                  </form>
                </section>
              </div>
            ) : (
              renderAuthGateCard()
            ))}
        </div>
      </div>
    </div>
  );
};
