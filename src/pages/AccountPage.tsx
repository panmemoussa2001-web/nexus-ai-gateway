import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Database,
  FileText,
  KeyRound,
  Laptop,
  LogIn,
  LogOut,
  MailCheck,
  Pencil,
  Phone,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserPlus,
  Users,
} from 'lucide-react';
import { computeDashboardMetrics } from '../engine/analytics';
import { apiRequest } from '../lib/apiClient';
import { PasswordInput } from '../components/PasswordInput';
import { useNexus } from '../state/NexusContext';
import type {
  ActiveSessionInfo,
  AdminAuditEntry,
  AdminClientDetails,
  AdminSaasOverview,
  AdminUserSummary,
  BillingPlan,
  PlanCode,
  UserPermissions,
  UserRole,
} from '../types/nexus';
import { formatFcfa, formatMoney } from '../../shared/billing';
import { formatDateWithLocale } from '../../shared/i18n';
import {
  ENTERPRISE_RBAC_LIST,
  getRbacProfileLabel,
  inferRbacProfileFromAccess,
  isValidRbacProfile,
  RBAC_CAPABILITY_LABELS,
  type RbacProfileKey,
} from '../../shared/rbac';
import { formatPaymentMethodLabel, formatProviderLabel } from '../components/PaymentMethodSelector';
import { WaveConfigBanner } from '../components/WaveConfigBanner';

export type AuthView = 'login' | 'register' | 'verify' | 'forgot';
type AdminTabId = 'clients' | 'payments' | 'invoices' | 'plans' | 'logs';

function formatCountdown(secondsLeft: number): string {
  const clamped = Math.max(0, Math.floor(secondsLeft));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const AccountPage: React.FC<{ initialAuthView?: AuthView }> = ({ initialAuthView }) => {
  const {
    user,
    backendHealth,
    adminStatus,
    refreshBackendHealth,
    workspaceMode,
    switchMode,
    pendingVerification,
    setPendingVerification,
    login,
    register,
    verifyEmail,
    resendVerification,
    forgotPassword,
    resetPassword,
    logout,
    updateProfile,
    listSessions,
    revokeSession,
    claimAdmin,
    listAdminUsers,
    setUserAccountStatus,
    updateUserAccess,
    listAdminAuditLogs,
    billingOverview,
    getAdminSaasOverview,
    getAdminClientDetails,
    updatePlanByAdmin,
    refundPaymentByAdmin,
    agents,
    approvals,
    auditLogs,
    policy,
    settings,
    navigate,
    t,
  } = useNexus();
  const language = settings.language;
  const activeCurrency = settings.currency ?? 'XOF';
  const formatAmount = (amountFcfa: number) => formatMoney(amountFcfa, activeCurrency, language);

  const [view, setView] = useState<AuthView>(initialAuthView ?? 'login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(() => pendingVerification.email || '');
  const [phone, setPhone] = useState(() => pendingVerification.phone || '');
  const [verificationChannel, setVerificationChannel] = useState<'email' | 'sms'>(
    () => pendingVerification.channel || 'email'
  );
  const [organization, setOrganization] = useState('');
  const [country, setCountry] = useState('Sénégal');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showTermsInline, setShowTermsInline] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [verificationCode, setVerificationCode] = useState('');
  const [countdownSeconds, setCountdownSeconds] = useState<number>(() => {
    if (!pendingVerification.expiresAt) return 0;
    return Math.max(0, Math.floor((Date.parse(pendingVerification.expiresAt) - Date.now()) / 1000));
  });
  const [resetRequested, setResetRequested] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [previewCodeHint, setPreviewCodeHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [editingProfile, setEditingProfile] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editOrganization, setEditOrganization] = useState('');

  const [sessions, setSessions] = useState<ActiveSessionInfo[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [adminSecretInput, setAdminSecretInput] = useState('');
  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([]);
  const [adminAuditLogs, setAdminAuditLogs] = useState<AdminAuditEntry[]>([]);
  const [adminSaasOverview, setAdminSaasOverview] = useState<AdminSaasOverview | null>(null);
  const [adminTab, setAdminTab] = useState<AdminTabId>('clients');
  const [inspectedClient, setInspectedClient] = useState<AdminClientDetails | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [planDrafts, setPlanDrafts] = useState<
    Record<
      string,
      {
        monthlyPriceFcfa: string;
        includedAgents: string;
        extraAgentPriceFcfa: string;
      }
    >
  >({});
  const [planSaveNotice, setPlanSaveNotice] = useState<string | null>(null);
  const [refundBusyId, setRefundBusyId] = useState<string | null>(null);
  const [refundNotice, setRefundNotice] = useState<string | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [clientSearch, setClientSearch] = useState('');
  const [clientRbacFilter, setClientRbacFilter] = useState<'ALL' | RbacProfileKey | 'custom'>('ALL');
  const [clientStatusFilter, setClientStatusFilter] = useState<'ALL' | 'active' | 'suspended'>('ALL');

  const metrics = useMemo(
    () => computeDashboardMetrics(auditLogs, approvals, agents),
    [auditLogs, approvals, agents]
  );

  const filteredAdminUsers = useMemo(() => {
    const query = clientSearch.trim().toLowerCase();
    return adminUsers.filter((client) => {
      if (clientStatusFilter !== 'ALL' && client.status !== clientStatusFilter) return false;
      const profile = inferRbacProfileFromAccess(client.role, client.permissions);
      if (clientRbacFilter !== 'ALL' && profile !== clientRbacFilter) return false;
      if (query) {
        return (
          client.fullName.toLowerCase().includes(query) ||
          client.email.toLowerCase().includes(query) ||
          (client.organization || '').toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [adminUsers, clientSearch, clientRbacFilter, clientStatusFilter]);

  const loadSessionsList = useCallback(async () => {
    if (!user) return;
    setSessionsLoading(true);
    const res = await listSessions();
    setSessionsLoading(false);
    if (res.ok && res.sessions) {
      setSessions(res.sessions);
    }
  }, [user, listSessions]);

  const loadAdminDirectory = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setAdminLoading(true);
    setAdminError(null);
    const [usersRes, logsRes, saasRes] = await Promise.all([
      listAdminUsers(),
      listAdminAuditLogs(),
      getAdminSaasOverview(),
    ]);
    setAdminLoading(false);
    if (!usersRes.ok) {
      setAdminError(usersRes.error ?? 'Impossible de charger les comptes clients.');
      return;
    }
    setAdminUsers(usersRes.users ?? []);
    if (logsRes.ok && logsRes.logs) {
      setAdminAuditLogs(logsRes.logs);
    }
    if (saasRes.ok && saasRes.overview) {
      setAdminSaasOverview(saasRes.overview);
      const nextDrafts: Record<
        string,
        { monthlyPriceFcfa: string; includedAgents: string; extraAgentPriceFcfa: string }
      > = {};
      for (const p of saasRes.overview.plans) {
        nextDrafts[p.code] = {
          monthlyPriceFcfa: String(p.monthlyPriceFcfa),
          includedAgents: String(p.includedAgents),
          extraAgentPriceFcfa: String(p.extraAgentPriceFcfa),
        };
      }
      setPlanDrafts(nextDrafts);
    }
  }, [user, listAdminUsers, listAdminAuditLogs, getAdminSaasOverview]);

  useEffect(() => {
    if (!user && initialAuthView) {
      setView(initialAuthView);
    }
  }, [initialAuthView, user]);

  useEffect(() => {
    if (view !== 'verify' || !pendingVerification.expiresAt) {
      setCountdownSeconds(0);
      return;
    }
    const updateRemaining = () => {
      const diff = Math.floor((Date.parse(pendingVerification.expiresAt!) - Date.now()) / 1000);
      setCountdownSeconds(Math.max(0, diff));
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [view, pendingVerification.expiresAt]);

  useEffect(() => {
    if (user) {
      setView('login');
      setEditFullName(user.fullName);
      setEditOrganization(user.organization || '');
      void loadSessionsList();
      if (user.role === 'admin') {
        void loadAdminDirectory();
      }
    } else {
      setSessions([]);
      setAdminUsers([]);
      setAdminAuditLogs([]);
      setAdminSaasOverview(null);
      setInspectedClient(null);
      setEditingProfile(false);
    }
  }, [user, loadSessionsList, loadAdminDirectory]);

  const clearBanners = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    if (!email.includes('@') || !email.includes('.')) {
      setErrorMsg(t.account.errEmail);
      return;
    }
    if (!password) {
      setErrorMsg(t.account.errPassword);
      return;
    }

    setSubmitting(true);
    const res = await login(email, password, rememberMe);
    setSubmitting(false);

    if (!res.ok) {
      if (res.code === 'EMAIL_NOT_VERIFIED') {
        setPendingVerification((prev) => ({
          ...prev,
          email: email.trim(),
        }));
        setView('verify');
        setErrorMsg(res.error ?? null);
        return;
      }
      setErrorMsg(res.error ?? 'Échec de connexion.');
      return;
    }
    setPassword('');
    setPreviewCodeHint(null);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    if (fullName.trim().length < 2) {
      setErrorMsg(t.account.errFullName);
      return;
    }
    if (!email.includes('@') || !email.includes('.')) {
      setErrorMsg(t.account.errEmail);
      return;
    }
    if (verificationChannel === 'sms' && phone.replace(/[^\d+]/g, '').length < 8) {
      setErrorMsg(
        language === 'fr'
          ? 'Veuillez saisir un numéro de téléphone valide (indicatif international recommandé, ex. +221 77 000 00 00) pour la vérification par SMS.'
          : 'Please enter a valid phone number (international format recommended, e.g. +221 77 000 00 00) for SMS verification.'
      );
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setErrorMsg(t.account.errPassword);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(t.account.errPasswordMismatch);
      return;
    }
    if (!termsAccepted) {
      setErrorMsg(
        language === 'fr'
          ? 'Veuillez accepter les Conditions Générales d’Utilisation pour créer votre compte.'
          : 'Please accept the Terms of Service to create your account.'
      );
      return;
    }

    setSubmitting(true);
    const res = await register({
      fullName,
      email,
      phone: phone.trim() || undefined,
      verificationChannel,
      organization,
      country,
      termsAccepted,
      password,
      confirmPassword,
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Échec lors de la création du compte.');
      return;
    }
    setPassword('');
    setConfirmPassword('');
    setVerificationCode('');
    setPreviewCodeHint(res.previewCode ?? null);
    if (res.delivered) {
      setSuccessMsg(
        res.verificationChannel === 'sms'
          ? language === 'fr'
            ? 'Un code de vérification à 6 chiffres vient d’être envoyé par SMS.'
            : 'A 6-digit verification code was sent by SMS.'
          : t.account.emailSentNotice
      );
    } else if (res.emailDelivery && res.emailDelivery !== 'preview') {
      setErrorMsg(
        res.deliveryDetail ??
          (language === 'fr'
            ? 'Le compte a été enregistré mais l’envoi de l’e-mail de vérification a échoué.'
            : 'Account created, but verification email delivery failed.')
      );
    } else if (res.deliveryDetail) {
      setSuccessMsg(res.deliveryDetail);
    } else {
      setSuccessMsg(null);
    }
    setView('verify');
  };

  const handleVerifyEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    if (!email.includes('@') || !email.includes('.')) {
      setErrorMsg(t.account.errEmail);
      return;
    }
    if (!/^\d{6}$/.test(verificationCode.trim())) {
      setErrorMsg(t.account.errCode);
      return;
    }

    setSubmitting(true);
    const res = await verifyEmail(email, verificationCode.trim());
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Code invalide.');
      return;
    }
    setVerificationCode('');
    setPreviewCodeHint(null);
  };

  const handleResendCode = async (overrideChannel?: 'email' | 'sms') => {
    clearBanners();
    if (!email.includes('@') || !email.includes('.')) {
      setErrorMsg(t.account.errEmail);
      return;
    }
    const targetChannel = overrideChannel ?? verificationChannel;
    setSubmitting(true);
    const res = await resendVerification(email, targetChannel);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Impossible de renvoyer le code.');
      return;
    }
    if (res.verificationChannel) {
      setVerificationChannel(res.verificationChannel);
    }
    setPreviewCodeHint(res.previewCode ?? null);
    if (res.delivered) {
      setSuccessMsg(
        targetChannel === 'sms'
          ? language === 'fr'
            ? 'Nouveau code de vérification généré et transmis par SMS.'
            : 'New verification code sent via SMS.'
          : t.account.emailSentNotice
      );
    } else if (res.emailDelivery && res.emailDelivery !== 'preview') {
      setErrorMsg(
        res.deliveryDetail ??
          (language === 'fr'
            ? 'Impossible d’envoyer le code via le fournisseur e-mail.'
            : 'Failed to deliver verification code via email provider.')
      );
    } else if (res.deliveryDetail) {
      setSuccessMsg(res.deliveryDetail);
    } else {
      setSuccessMsg(t.account.emailSentNotice);
    }
  };

  const handleRequestResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    if (!email.includes('@') || !email.includes('.')) {
      setErrorMsg(t.account.errEmail);
      return;
    }
    setSubmitting(true);
    const res = await forgotPassword(email);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Impossible de lancer la réinitialisation.');
      return;
    }
    setResetRequested(true);
    setPreviewCodeHint(res.previewCode ?? null);
    setSuccessMsg(t.account.emailSentNotice);
  };

  const handleCompleteResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    if (!/^\d{6}$/.test(resetCode.trim())) {
      setErrorMsg(t.account.errCode);
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setErrorMsg(t.account.errPassword);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg(t.account.errPasswordMismatch);
      return;
    }
    setSubmitting(true);
    const res = await resetPassword({
      email,
      code: resetCode.trim(),
      newPassword,
      confirmPassword: confirmNewPassword,
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Échec de réinitialisation.');
      return;
    }
    setResetCode('');
    setNewPassword('');
    setConfirmNewPassword('');
    setResetRequested(false);
    setPreviewCodeHint(null);
    setView('login');
    setSuccessMsg(t.account.resetSuccessMsg);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    if (editFullName.trim().length < 2) {
      setErrorMsg(t.account.errFullName);
      return;
    }
    setSubmitting(true);
    const res = await updateProfile({
      fullName: editFullName,
      organization: editOrganization,
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Impossible de mettre à jour le profil.');
      return;
    }
    setEditingProfile(false);
    setSuccessMsg(t.account.profileSavedMsg);
  };

  const handleRevokeSession = async (sessionId: string) => {
    const res = await revokeSession(sessionId);
    if (res.ok) {
      await loadSessionsList();
    } else {
      setErrorMsg(res.error ?? 'Impossible de révoquer la session.');
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearBanners();
    setSubmitting(true);
    const res = await claimAdmin(adminSecretInput || undefined);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Impossible d’activer le rôle administrateur.');
      return;
    }
    setAdminSecretInput('');
    setSuccessMsg(t.account.roleAdmin);
  };

  const handleToggleClientStatus = async (target: AdminUserSummary) => {
    const nextStatus = target.status === 'active' ? 'suspended' : 'active';
    const res = await setUserAccountStatus(target.id, nextStatus);
    if (!res.ok) {
      setAdminError(res.error ?? 'Action refusée.');
      return;
    }
    await loadAdminDirectory();
  };

  const handleRoleChange = async (target: AdminUserSummary, nextRole: UserRole) => {
    const res = await updateUserAccess(target.id, { role: nextRole });
    if (!res.ok) {
      setAdminError(res.error ?? 'Impossible de modifier le rôle.');
      return;
    }
    await loadAdminDirectory();
  };

  const handleRbacProfileChange = async (target: AdminUserSummary, profile: RbacProfileKey) => {
    const res = await updateUserAccess(target.id, { rbacProfile: profile });
    if (!res.ok) {
      setAdminError(res.error ?? 'Impossible d’appliquer le profil RBAC.');
      return;
    }
    await loadAdminDirectory();
  };

  const handlePermissionToggle = async (
    target: AdminUserSummary,
    key: keyof UserPermissions
  ) => {
    const res = await updateUserAccess(target.id, {
      permissions: { [key]: !target.permissions[key] },
    });
    if (!res.ok) {
      setAdminError(res.error ?? 'Impossible de modifier les permissions.');
      return;
    }
    await loadAdminDirectory();
  };

  const handleInspectClient = async (userId: string) => {
    setInspectLoading(true);
    setAdminError(null);
    const res = await getAdminClientDetails(userId);
    setInspectLoading(false);
    if (!res.ok || !res.details) {
      setAdminError(res.error ?? 'Impossible d’inspecter ce client.');
      return;
    }
    setInspectedClient(res.details);
  };

  const handleSavePlanConfig = async (plan: BillingPlan) => {
    const draft = planDrafts[plan.code];
    if (!draft) return;
    setAdminError(null);
    setPlanSaveNotice(null);
    const monthly = Number(draft.monthlyPriceFcfa);
    const included = Number(draft.includedAgents);
    const extra = Number(draft.extraAgentPriceFcfa);
    if (!Number.isFinite(monthly) || monthly < 0 || !Number.isFinite(extra) || extra < 0 || !Number.isFinite(included) || included < 0) {
      setAdminError(language === 'fr' ? 'Valeurs tarifaires FCFA invalides.' : 'Invalid FCFA pricing values.');
      return;
    }
    const res = await updatePlanByAdmin(plan.code as PlanCode, {
      monthlyPriceFcfa: Math.round(monthly),
      includedAgents: Math.round(included),
      extraAgentPriceFcfa: Math.round(extra),
    });
    if (!res.ok) {
      setAdminError(res.error ?? 'Impossible de mettre à jour le plan.');
      return;
    }
    setPlanSaveNotice(
      language === 'fr'
        ? `Plan ${plan.code} mis à jour (${formatFcfa(monthly)} / mois).`
        : `Plan ${plan.code} updated (${formatFcfa(monthly)} / mo).`
    );
    await loadAdminDirectory();
  };

  const handleRefundPayment = async (paymentId: string) => {
    setAdminError(null);
    setRefundNotice(null);
    setRefundBusyId(paymentId);
    const res = await refundPaymentByAdmin(
      paymentId,
      language === 'fr' ? 'Remboursement administrateur NEXUS' : 'NEXUS administrator refund'
    );
    setRefundBusyId(null);
    if (!res.ok) {
      setAdminError(
        res.error ??
          (language === 'fr'
            ? 'Impossible de rembourser ce paiement.'
            : 'Unable to refund this payment.')
      );
      return;
    }
    setRefundNotice(
      language === 'fr'
        ? 'Paiement remboursé avec succès. Abonnement et agents payants suspendus.'
        : 'Payment refunded successfully. Subscription and paid agents suspended.'
    );
    await loadAdminDirectory();
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t.account.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t.account.subtitle}
        </p>
      </div>

      {/* Backend Connectivity Diagnostic Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] px-4 py-3 text-xs">
        <div className="flex items-start sm:items-center gap-2.5">
          <Activity
            className={`h-4 w-4 shrink-0 mt-0.5 sm:mt-0 ${
              backendHealth?.ok ? 'text-emerald-500' : 'text-rose-500'
            }`}
            aria-hidden="true"
          />
          <div>
            <span className="font-semibold text-slate-900 dark:text-white">
              {t.account.backendHealthTitle}:{' '}
            </span>
            {backendHealth === null ? (
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                ...
              </span>
            ) : backendHealth.ok ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                {backendHealth.database === 'cloudflare-d1'
                  ? language === 'fr'
                    ? 'Base D1 opérationnelle (cloudflare-d1)'
                    : 'D1 Database Operational (cloudflare-d1)'
                  : `${t.account.backendOnline} (${backendHealth.database})`}
                <span className="text-slate-500 dark:text-slate-400 font-normal">
                  {' · '}
                  {language === 'fr' ? 'E-mail' : 'Email'}:{' '}
                  {backendHealth.emailConfigured ? backendHealth.emailProvider : language === 'fr' ? 'non configuré' : 'unconfigured'}
                  {' · SMS: '}
                  {backendHealth.smsConfigured ? backendHealth.smsProvider : language === 'fr' ? 'non configuré' : 'unconfigured'}
                </span>
              </span>
            ) : (
              <span className="text-rose-600 dark:text-rose-400 font-medium">
                {backendHealth.code === 'SESSION_SECRET_MISSING' ||
                backendHealth.code === 'D1_NOT_BOUND' ||
                backendHealth.code === 'D1_MIGRATIONS_PENDING'
                  ? language === 'fr'
                    ? 'Configuration requise (Worker en ligne)'
                    : 'Configuration required (Worker online)'
                  : t.account.backendOffline}
                {backendHealth.error ? ` — ${backendHealth.error}` : ''}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            void refreshBackendHealth();
          }}
          className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start sm:self-auto shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t.account.recheckBackendBtn}</span>
        </button>
      </div>

      {!user ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Auth Form Card */}
          <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-1">
              <button
                type="button"
                onClick={() => {
                  setView('login');
                  clearBanners();
                }}
                className={`flex-1 rounded px-3 py-2 text-xs font-semibold transition-colors ${
                  view === 'login'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.account.signInTab}
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('register');
                  clearBanners();
                }}
                className={`flex-1 rounded px-3 py-2 text-xs font-semibold transition-colors ${
                  view === 'register' || view === 'verify'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.account.registerTab}
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('forgot');
                  clearBanners();
                }}
                className={`flex-1 rounded px-3 py-2 text-xs font-semibold transition-colors ${
                  view === 'forgot'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.account.forgotTab}
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-rose-700 dark:text-rose-300"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-700 dark:text-emerald-300"
              >
                {successMsg}
              </div>
            )}

            {previewCodeHint && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                <div>{t.account.previewCodeNotice}</div>
                <div className="font-mono text-base font-bold tracking-widest" data-testid="preview-code-value">
                  {previewCodeHint}
                </div>
              </div>
            )}

            {view === 'login' && (
              <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.account.emailLabel}
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t.account.emailPlaceholder}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {t.account.passwordLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setView('forgot');
                        clearBanners();
                      }}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.account.forgotLink}
                    </button>
                  </div>
                  <PasswordInput
                    id="login-password"
                    autoComplete="current-password"
                    value={password}
                    onChange={setPassword}
                    language={language}
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 select-none cursor-pointer">
                  <input
                    id="login-remember-me"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
                  />
                  <span>{t.account.rememberMeLabel}</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
                >
                  <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t.account.submitSignIn}</span>
                </button>
              </form>
            )}

            {view === 'register' && (
              <form onSubmit={handleRegisterSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="reg-fullname"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.account.fullNameLabel}
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t.account.fullNamePlaceholder}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.account.emailLabel}
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t.account.emailPlaceholder}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-phone"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {language === 'fr'
                      ? 'Numéro de téléphone (format international recommandé)'
                      : 'Phone Number (international format recommended)'}
                  </label>
                  <div className="relative">
                    <Phone
                      className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="reg-phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+221 77 000 00 00"
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] ps-9 pe-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {language === 'fr'
                      ? 'Canal de vérification du compte'
                      : 'Account verification channel'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setVerificationChannel('email')}
                      className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold transition-colors min-h-[40px] ${
                        verificationChannel === 'email'
                          ? 'border-blue-600 bg-blue-600/15 text-blue-700 dark:text-blue-300'
                          : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <MailCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{language === 'fr' ? 'Par E-mail' : 'Via Email'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerificationChannel('sms')}
                      className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold transition-colors min-h-[40px] ${
                        verificationChannel === 'sms'
                          ? 'border-violet-600 bg-violet-600/15 text-violet-700 dark:text-violet-300'
                          : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{language === 'fr' ? 'Par SMS' : 'Via SMS'}</span>
                    </button>
                  </div>
                  {verificationChannel === 'sms' && backendHealth && !backendHealth.smsConfigured && (
                    <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                      {language === 'fr'
                        ? 'Fournisseur SMS (Twilio ou SMS_WEBHOOK_URL) non configuré sur ce serveur. Choisissez E-mail ou configurez les secrets SMS avant de soumettre.'
                        : 'SMS provider (Twilio or SMS_WEBHOOK_URL) is not configured on this server. Select Email or configure SMS secrets first.'}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="reg-org"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t.account.orgLabel}
                    </label>
                    <input
                      id="reg-org"
                      type="text"
                      autoComplete="organization"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder={t.account.orgPlaceholder}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reg-country"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {language === 'fr' ? 'Pays' : 'Country'}
                    </label>
                    <select
                      id="reg-country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      {[
                        'Sénégal',
                        'Côte d’Ivoire',
                        'Mali',
                        'Burkina Faso',
                        'Bénin',
                        'Togo',
                        'Cameroun',
                        'Maroc',
                        'France',
                        'Canada',
                        'États-Unis',
                        'International / Autre',
                      ].map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.account.passwordLabel}
                  </label>
                  <PasswordInput
                    id="reg-password"
                    autoComplete="new-password"
                    value={password}
                    onChange={setPassword}
                    showStrength
                    language={language}
                  />
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t.account.passwordHint}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.account.confirmPasswordLabel}
                  </label>
                  <PasswordInput
                    id="reg-confirm-password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    placeholder={t.account.confirmPasswordPlaceholder}
                    language={language}
                  />
                </div>

                <div className="space-y-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      id="reg-terms-accepted"
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => setTermsAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500 shrink-0"
                    />
                    <span>
                      {language === 'fr'
                        ? 'J’accepte les Conditions Générales d’Utilisation (CGU) et la politique de confidentialité de NEXUS AI GATEWAY.'
                        : 'I accept the NEXUS AI GATEWAY Terms of Service and Privacy Policy.'}{' '}
                      <button
                        type="button"
                        onClick={() => setShowTermsInline((v) => !v)}
                        className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        {showTermsInline
                          ? language === 'fr'
                            ? '(Masquer)'
                            : '(Hide)'
                          : language === 'fr'
                            ? '(Lire les CGU)'
                            : '(Read Terms)'}
                      </button>
                    </span>
                  </label>
                  {showTermsInline && (
                    <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {language === 'fr'
                        ? 'Vos données (compte, organisations, politiques de sécurité, journaux et facturation) sont isolées par espace client, chiffrées côté serveur (PBKDF2-SHA256 / AES-256-GCM) et exportables à tout moment depuis Paramètres → Confidentialité & RGPD.'
                        : 'Your account, organization, policy, audit, and billing records are tenant-isolated, server-encrypted (PBKDF2-SHA256 / AES-256-GCM), and exportable anytime in Settings → Privacy & GDPR.'}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
                >
                  <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t.account.submitRegister}</span>
                </button>
              </form>
            )}

            {view === 'verify' && (
              <form onSubmit={handleVerifyEmailSubmit} noValidate className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                      {verificationChannel === 'sms' ? (
                        <Smartphone className="h-4 w-4 text-violet-500" aria-hidden="true" />
                      ) : (
                        <MailCheck className="h-4 w-4 text-blue-500" aria-hidden="true" />
                      )}
                      <span>
                        {verificationChannel === 'sms'
                          ? language === 'fr'
                            ? 'Vérification par code SMS'
                            : 'SMS Code Verification'
                          : t.account.verificationTitle}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {verificationChannel === 'sms' && phone
                        ? language === 'fr'
                          ? `Saisissez le code à 6 chiffres envoyé au ${phone}.`
                          : `Enter the 6-digit code sent to ${phone}.`
                        : t.account.verificationSubtitle}
                    </p>
                  </div>
                  {pendingVerification.expiresAt && (
                    <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                      <Clock className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                      <span>
                        {countdownSeconds > 0
                          ? `${language === 'fr' ? 'Expire dans' : 'Expires in'} ${formatCountdown(countdownSeconds)}`
                          : language === 'fr'
                            ? 'Code expiré'
                            : 'Code expired'}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="verify-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.account.emailLabel}
                  </label>
                  <input
                    id="verify-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="verify-code"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t.account.verificationCodeLabel}
                  </label>
                  <input
                    id="verify-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value)}
                    placeholder="123456"
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-base tracking-widest text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t.account.verifyEmailBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleResendCode('email')}
                    className="rounded-md border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {language === 'fr' ? 'Renvoyer par e-mail' : 'Resend by Email'}
                  </button>
                  {(phone.trim() || verificationChannel === 'sms') && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleResendCode('sms')}
                      className="rounded-md border border-violet-500/40 px-3.5 py-2.5 text-xs font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-500/10 whitespace-nowrap"
                    >
                      {language === 'fr' ? 'Renvoyer par SMS' : 'Resend by SMS'}
                    </button>
                  )}
                </div>
              </form>
            )}

            {view === 'forgot' && (
              <div className="space-y-4">
                <form onSubmit={handleRequestResetSubmit} noValidate className="space-y-3">
                  <div>
                    <label
                      htmlFor="forgot-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t.account.emailLabel}
                    </label>
                    <input
                      id="forgot-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t.account.emailPlaceholder}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-blue-500/40 bg-blue-600/10 px-4 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-600/20"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.account.sendResetCodeBtn}</span>
                  </button>
                </form>

                {resetRequested && (
                  <form
                    onSubmit={handleCompleteResetSubmit}
                    noValidate
                    className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4"
                  >
                    <div>
                      <label
                        htmlFor="reset-code"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        {t.account.verificationCodeLabel}
                      </label>
                      <input
                        id="reset-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="123456"
                        className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 font-mono text-base tracking-widest text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reset-new-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        {t.account.newPasswordLabel}
                      </label>
                      <PasswordInput
                        id="reset-new-password"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={setNewPassword}
                        showStrength
                        language={language}
                      />
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {t.account.passwordHint}
                      </p>
                    </div>
                    <div>
                      <label
                        htmlFor="reset-confirm-password"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        {t.account.confirmPasswordLabel}
                      </label>
                      <PasswordInput
                        id="reset-confirm-password"
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={setConfirmNewPassword}
                        placeholder={t.account.confirmPasswordPlaceholder}
                        language={language}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                    >
                      <span>{t.account.resetPasswordBtn}</span>
                    </button>
                  </form>
                )}
              </div>
            )}

            <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => {
                  switchMode('demo');
                  navigate('dashboard');
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <span>{t.account.continueDemoBtn}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Backend Architecture Disclosure */}
          <aside className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-3 self-start">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400">
              <Database className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.account.backendTitle}</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {t.account.backendBody}
            </p>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-disc ps-4">
              {t.account.backendBullets.map((item) => (
                <li key={item} className="leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          </aside>
        </div>
      ) : (
        <div className="space-y-6">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div
              role="status"
              className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300"
            >
              {successMsg}
            </div>
          )}

          {/* Personal Account Dashboard */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t.account.personalDashboardTitle}</span>
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {user.fullName}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">{user.email}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start">
                <button
                  type="button"
                  onClick={() => {
                    setEditFullName(user.fullName);
                    setEditOrganization(user.organization || '');
                    setEditingProfile((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.account.editProfileBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.common.signOut}</span>
                </button>
              </div>
            </div>

            {editingProfile && (
              <form
                onSubmit={handleSaveProfile}
                className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                <div>
                  <label
                    htmlFor="edit-fullname"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {t.account.fullNameLabel}
                  </label>
                  <input
                    id="edit-fullname"
                    type="text"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-organization"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {t.account.organizationLabel}
                  </label>
                  <input
                    id="edit-organization"
                    type="text"
                    value={editOrganization}
                    onChange={(e) => setEditOrganization(e.target.value)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                  >
                    {t.account.saveProfileBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingProfile(false)}
                    className="rounded-md border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {t.account.cancelEditBtn}
                  </button>
                </div>
              </form>
            )}

            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-6 text-sm">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  {t.account.accountIdLabel}
                </dt>
                <dd className="mt-1 font-mono text-xs font-semibold text-slate-900 dark:text-white">
                  {user.id}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  {t.account.organizationLabel}
                </dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-white">
                  {user.organization || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  {t.account.roleLabel}
                </dt>
                <dd
                  className={`mt-1 text-xs font-semibold ${
                    user.role === 'admin'
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {user.role === 'admin' ? t.account.roleAdmin : t.account.roleClient}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  {t.account.emailStatusLabel}
                </dt>
                <dd className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {user.emailVerified ? t.account.emailVerifiedBadge : t.account.emailUnverifiedBadge}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  {t.account.memberSinceLabel}
                </dt>
                <dd className="mt-1 font-mono text-xs text-slate-700 dark:text-slate-300">
                  {formatDateWithLocale(user.createdAt, {
                    language,
                    timezone: settings.timezone,
                    dateFormat: settings.dateFormat,
                  })}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">
                  {t.account.activeModeLabel}
                </dt>
                <dd
                  className={`mt-1 text-xs font-semibold ${
                    workspaceMode === 'account'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {workspaceMode === 'account'
                    ? t.common.accountModeLabel
                    : t.common.demoModeLabel}
                </dd>
              </div>
            </dl>

            {/* Live Active Workspace Snapshot */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 border-t border-slate-200 dark:border-slate-800 pt-5">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.dashboard.kpiAgents}
                </div>
                <div className="mt-1 font-mono text-xl font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                  {metrics.registeredAgents}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.dashboard.kpiTotal}
                </div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                  {metrics.totalRequests}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.dashboard.kpiPending}
                </div>
                <div className="mt-1 font-mono text-xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  {metrics.pendingApprovals}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.dashboard.maxCapLabel}
                </div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatAmount(policy.maxTransactionAmount)}
                </div>
              </div>
            </div>

            {/* Commercial SaaS Subscription Summary */}
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {billingOverview?.subscription
                    ? `${t.saas.planLabel}: ${billingOverview.subscription.planCode} (${billingOverview.subscription.status.toUpperCase()})`
                    : t.saas.noSubscriptionTitle}
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  {billingOverview?.subscription ? (
                    <>
                      <span>{formatAmount(billingOverview.currentMonthlyFcfa)} {t.saas.perMonth}</span>
                      {activeCurrency !== 'XOF' && (
                        <span className="font-mono"> ({formatFcfa(billingOverview.currentMonthlyFcfa, language)})</span>
                      )}
                      <span> · {billingOverview.activeAgentsCount} / {billingOverview.totalAllowedAgents} agents</span>
                      {billingOverview.subscription.currentPeriodEnd && (
                        <span>
                          {' · '}
                          {t.saas.expiryDate}{' '}
                          {formatDateWithLocale(billingOverview.subscription.currentPeriodEnd, {
                            language,
                            timezone: settings.timezone,
                            dateFormat: settings.dateFormat,
                          })}
                        </span>
                      )}
                    </>
                  ) : (
                    t.saas.noSubscriptionBody
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => navigate('subscriptions')}
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                >
                  {t.nav.subscriptions}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('billing')}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {t.nav.billing}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 dark:border-slate-800 pt-5">
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
              >
                <span>{t.account.openPersonalDashboard}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>

              {workspaceMode === 'account' ? (
                <button
                  type="button"
                  onClick={() => switchMode('demo')}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {t.account.useDemoBtn}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('account')}
                  className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                >
                  {t.account.usePersonalBtn}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate('settings')}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-500/10 px-3.5 py-2.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 transition-colors"
              >
                <Settings className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{language === 'fr' ? 'Paramètres complets (Profil & Sécurité)' : 'Full Profile & Security Settings'}</span>
              </button>
            </div>

            {/* Personal Workspace Recent History */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t.account.recentPersonalActivityTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => navigate('audit')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {t.dashboard.viewAllLogs}
                </button>
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.account.recentPersonalActivityEmpty}
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {auditLogs.slice(0, 5).map((item) => (
                    <div
                      key={item.id}
                      className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                    >
                      <div className="truncate">
                        <span className="font-mono text-slate-500 dark:text-slate-400 me-2">
                          {item.requestId}
                        </span>
                        <span className="font-medium text-slate-900 dark:text-white">
                          {item.agentName}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {' — '}
                          {item.requestedAction}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold shrink-0 ${
                          item.decision === 'ALLOW'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : item.decision === 'BLOCK'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {item.decision}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Multi-device Active Sessions */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Laptop className="h-4 w-4 text-blue-500" aria-hidden="true" />
                  <span>{t.account.sessionsTitle}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {t.account.sessionsSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {sessions.filter((s) => !s.isCurrent).length > 0 && (
                  <button
                    type="button"
                    disabled={sessionsLoading}
                    onClick={async () => {
                      const res = await apiRequest<{ revokedCount?: number }>(
                        '/api/account/sessions/revoke-others',
                        { method: 'POST', lang: language }
                      );
                      if (res.ok) {
                        setSuccessMsg(
                          language === 'fr'
                            ? `${res.data?.revokedCount ?? 0} autre(s) session(s) déconnectée(s).`
                            : `${res.data?.revokedCount ?? 0} other session(s) disconnected.`
                        );
                        await loadSessionsList();
                      }
                    }}
                    className="rounded border border-rose-500/40 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  >
                    {language === 'fr' ? 'Déconnecter les autres appareils' : 'Sign out other devices'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={sessionsLoading}
                  onClick={() => {
                    void loadSessionsList();
                  }}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.account.refreshSessionsBtn}</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {s.deviceLabel}
                      </span>
                      {s.isCurrent && (
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          {t.account.currentDeviceBadge}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {s.id} ·{' '}
                      {formatDateWithLocale(s.lastSeenAt, {
                        language,
                        timezone: settings.timezone,
                        dateFormat: settings.dateFormat,
                        includeTime: true,
                      })}
                    </div>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleRevokeSession(s.id);
                      }}
                      className="rounded border border-rose-500/40 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 self-start sm:self-auto"
                    >
                      {t.account.revokeSessionBtn}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* First-Run Owner Admin Claim (only when zero admin exists or ADMIN_BOOTSTRAP_SECRET is set) */}
          {user.role !== 'admin' && (!adminStatus?.hasAdmin || adminStatus?.requiresSecret) && (
            <section className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-5 sm:p-6 space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  <span>{t.account.adminClaimTitle}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {t.account.adminClaimBody}
                </p>
              </div>
              <form onSubmit={handleClaimAdmin} className="flex flex-col sm:flex-row gap-3">
                {adminStatus?.requiresSecret && (
                  <div className="flex-1">
                    <PasswordInput
                      value={adminSecretInput}
                      onChange={setAdminSecretInput}
                      placeholder={t.account.adminSecretLabel}
                      ariaLabel={t.account.adminSecretLabel}
                      language={language}
                      className="bg-white dark:bg-[#070D1A]"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{t.account.adminClaimBtn}</span>
                </button>
              </form>
            </section>
          )}

          {/* Private Admin SaaS Console (Strictly role === 'admin') */}
          {user.role === 'admin' && (
            <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    <span>{t.account.adminPanelTitle}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    {t.account.adminPanelSubtitle}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => navigate('owner-control')}
                    className="inline-flex items-center gap-1.5 rounded border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-500/20"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{language === 'fr' ? 'NEXUS Control Center' : 'Control Center'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={adminLoading}
                    onClick={() => {
                      void loadAdminDirectory();
                    }}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.account.refreshSessionsBtn}</span>
                  </button>
                </div>
              </div>

              {adminError && (
                <div role="alert" className="rounded border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
                  {adminError}
                </div>
              )}

              {adminSaasOverview && !adminSaasOverview.multiProviderReadiness?.anyConfigured && (
                <WaveConfigBanner
                  readiness={adminSaasOverview.waveReadiness}
                  multiReadiness={adminSaasOverview.multiProviderReadiness}
                />
              )}

              {/* SaaS Commercial & Financial KPIs (Confirmed Payments Only) */}
              {adminSaasOverview && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.saas.adminClientsLabel}</div>
                      <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                        {adminSaasOverview.metrics.totalClients}
                      </div>
                    </div>
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.saas.adminActiveSubsLabel}</div>
                      <div className="mt-1 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {adminSaasOverview.metrics.activeSubscriptions}
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        STARTER: {adminSaasOverview.metrics.starterSubscriptions} · PRO: {adminSaasOverview.metrics.proSubscriptions}
                      </div>
                    </div>
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.saas.adminExpiredSubsLabel}</div>
                      <div className="mt-1 font-mono text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                        {adminSaasOverview.metrics.expiredSubscriptions}
                      </div>
                    </div>
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.saas.adminAgentsLabel}</div>
                      <div className="mt-1 font-mono text-lg font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                        {adminSaasOverview.metrics.totalAgentsCreated}
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {language === 'fr' ? 'Actifs' : 'Active'}: {adminSaasOverview.metrics.activeAgentsCount}
                      </div>
                    </div>
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-3">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.saas.adminConfirmedPayLabel}</div>
                      <div className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                        {adminSaasOverview.metrics.confirmedPaymentsCount}
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {language === 'fr' ? 'Att' : 'Pend'}: {adminSaasOverview.metrics.pendingPaymentsCount} ·{' '}
                        {language === 'fr' ? 'Err' : 'Fail'}: {adminSaasOverview.metrics.failedPaymentsCount} ·{' '}
                        {language === 'fr' ? 'Remb' : 'Ref'}: {adminSaasOverview.metrics.refundedPaymentsCount}
                      </div>
                    </div>
                    <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3">
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-300">{t.saas.adminRevenueLabel}</div>
                      <div className="mt-1 font-mono text-base font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {formatAmount(adminSaasOverview.metrics.confirmedRevenueFcfa)}
                      </div>
                      {activeCurrency !== 'XOF' && (
                        <div className="mt-0.5 text-[10px] font-mono text-emerald-700/80 dark:text-emerald-300/80 tabular-nums">
                          {formatFcfa(adminSaasOverview.metrics.confirmedRevenueFcfa, language)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Admin-Only Masked Receiving Account Status */}
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                        <span>
                          {language === 'fr'
                            ? 'Compte de réception marchand privé (Admin uniquement)'
                            : 'Private Merchant Receiving Account (Admin only)'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {language === 'fr'
                          ? 'Numéro masqué côté serveur (secret MERCHANT_PAYOUT_PHONE). Code PIN jamais demandé ni stocké. Strictement invisible aux clients.'
                          : 'Server-masked receiving number (MERCHANT_PAYOUT_PHONE secret). PIN never requested or stored. Strictly hidden from clients.'}
                      </p>
                    </div>
                    <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white shrink-0">
                      {adminSaasOverview.adminPayoutSummary.payoutPhoneConfigured
                        ? adminSaasOverview.adminPayoutSummary.maskedReceivingPhone
                        : language === 'fr'
                          ? 'Non configuré (MERCHANT_PAYOUT_PHONE)'
                          : 'Not configured (MERCHANT_PAYOUT_PHONE)'}
                    </div>
                  </div>
                </div>
              )}

              {/* Admin Console Section Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                {(
                  [
                    ['clients', language === 'fr' ? 'Clients & Permissions' : 'Clients & Access'],
                    ['payments', language === 'fr' ? 'Paiements & Erreurs' : 'Payments & Errors'],
                    ['invoices', language === 'fr' ? 'Factures' : 'Invoices'],
                    ['plans', language === 'fr' ? 'Plans STARTER / PRO' : 'Plans STARTER / PRO'],
                    ['logs', t.account.adminAuditLogsTitle],
                  ] as Array<[AdminTabId, string]>
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => setAdminTab(tabId)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      adminTab === tabId
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {adminTab === 'clients' && (
                <div className="space-y-4">
                  {/* 4-Role Enterprise RBAC Reference Matrix */}
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {language === 'fr'
                          ? 'Matrice RBAC Entreprise (4 profils opérationnels)'
                          : 'Enterprise RBAC Matrix (4 operational profiles)'}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {language === 'fr'
                          ? 'Appliquez un profil prédéfini ou personnalisez les droits par compte'
                          : 'Apply a standard role preset or customize granular account permissions'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                      {ENTERPRISE_RBAC_LIST.map((roleDef) => (
                        <div
                          key={roleDef.key}
                          className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-2.5 space-y-1.5"
                        >
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {language === 'fr' ? roleDef.labelFr : roleDef.labelEn}
                          </div>
                          <p className="text-slate-500 dark:text-slate-400 leading-snug">
                            {language === 'fr' ? roleDef.summaryFr : roleDef.summaryEn}
                          </p>
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {roleDef.capabilities.slice(0, 4).map((cap) => (
                              <span
                                key={cap}
                                className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:text-slate-300"
                              >
                                {language === 'fr'
                                  ? RBAC_CAPABILITY_LABELS[cap].fr
                                  : RBAC_CAPABILITY_LABELS[cap].en}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Client Directory Search & Filter Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <input
                        type="search"
                        value={clientSearch}
                        onChange={(e) => setClientSearch(e.target.value)}
                        placeholder={
                          language === 'fr'
                            ? 'Filtrer par nom, e-mail ou entreprise...'
                            : 'Filter by name, email, or organization...'
                        }
                        aria-label={language === 'fr' ? 'Rechercher un client' : 'Search clients'}
                        className="w-full sm:w-64 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                      <select
                        value={clientRbacFilter}
                        onChange={(e) =>
                          setClientRbacFilter(e.target.value as 'ALL' | RbacProfileKey | 'custom')
                        }
                        aria-label={language === 'fr' ? 'Filtrer par rôle RBAC' : 'Filter by RBAC role'}
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="ALL">{language === 'fr' ? 'Tous les rôles RBAC' : 'All RBAC roles'}</option>
                        {ENTERPRISE_RBAC_LIST.map((r) => (
                          <option key={r.key} value={r.key}>
                            {getRbacProfileLabel(r.key, language)}
                          </option>
                        ))}
                        <option value="custom">{getRbacProfileLabel('custom', language)}</option>
                      </select>
                      <select
                        value={clientStatusFilter}
                        onChange={(e) =>
                          setClientStatusFilter(e.target.value as 'ALL' | 'active' | 'suspended')
                        }
                        aria-label={language === 'fr' ? 'Filtrer par statut' : 'Filter by status'}
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="ALL">{language === 'fr' ? 'Tous les statuts' : 'All statuses'}</option>
                        <option value="active">{t.account.statusActive}</option>
                        <option value="suspended">{t.account.statusSuspended}</option>
                      </select>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {filteredAdminUsers.length} / {adminUsers.length}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2 pe-3">{t.account.fullNameLabel}</th>
                          <th className="py-2 pe-3">{t.account.emailLabel}</th>
                          <th className="py-2 pe-3">{language === 'fr' ? 'Profil RBAC' : 'RBAC Role'}</th>
                          <th className="py-2 pe-3">{t.account.permissionsLabel}</th>
                          <th className="py-2 pe-3">{t.common.status}</th>
                          <th className="py-2 pe-3 text-end">{t.nav.agents}</th>
                          <th className="py-2 pe-3 text-end">{t.account.sessionsTitle}</th>
                          <th className="py-2 text-end">{t.common.action}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {filteredAdminUsers.map((client) => {
                          const inferredProfile = inferRbacProfileFromAccess(
                            client.role,
                            client.permissions
                          );
                          return (
                            <tr key={client.id}>
                              <td className="py-2.5 pe-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                                <div>{client.fullName}</div>
                                {client.organization && (
                                  <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                    {client.organization}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 pe-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {client.email}
                              </td>
                              <td className="py-2.5 pe-3 whitespace-nowrap">
                                {client.id === user.id ? (
                                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                                    {getRbacProfileLabel('admin', language)}
                                  </span>
                                ) : (
                                  <select
                                    aria-label={`${t.account.roleSelectLabel} ${client.email}`}
                                    value={inferredProfile}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (isValidRbacProfile(val)) {
                                        void handleRbacProfileChange(client, val);
                                      } else {
                                        void handleRoleChange(client, 'client');
                                      }
                                    }}
                                    className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#070D1A] px-2 py-1 text-xs text-slate-900 dark:text-white"
                                  >
                                    {ENTERPRISE_RBAC_LIST.map((r) => (
                                      <option key={r.key} value={r.key}>
                                        {getRbacProfileLabel(r.key, language)}
                                      </option>
                                    ))}
                                    {inferredProfile === 'custom' && (
                                      <option value="custom">
                                        {getRbacProfileLabel('custom', language)}
                                      </option>
                                    )}
                                  </select>
                                )}
                              </td>
                              <td className="py-2.5 pe-3">
                                <div className="flex flex-wrap gap-2">
                                  {(
                                    [
                                      ['canManageAgents', t.account.permAgents],
                                      ['canEditPolicies', t.account.permPolicies],
                                      ['canSimulate', t.account.permSimulate],
                                      ['canReviewApprovals', t.account.permApprovals],
                                    ] as Array<[keyof UserPermissions, string]>
                                  ).map(([permKey, label]) => (
                                    <label
                                      key={permKey}
                                      className="inline-flex items-center gap-1 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer"
                                    >
                                      <input
                                        type="checkbox"
                                        disabled={client.role === 'admin'}
                                        checked={Boolean(client.permissions?.[permKey])}
                                        onChange={() => {
                                          void handlePermissionToggle(client, permKey);
                                        }}
                                        className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700 text-blue-600"
                                      />
                                      <span>{label}</span>
                                    </label>
                                  ))}
                                </div>
                              </td>
                              <td className="py-2.5 pe-3 whitespace-nowrap">
                                <span
                                  className={`font-semibold ${
                                    client.status === 'active'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {client.status === 'active'
                                    ? t.account.statusActive
                                    : t.account.statusSuspended}
                                </span>
                              </td>
                              <td className="py-2.5 pe-3 text-end font-mono tabular-nums">
                                {client.agentsCount}
                              </td>
                              <td className="py-2.5 pe-3 text-end font-mono tabular-nums">
                                {client.activeSessionsCount}
                              </td>
                              <td className="py-2.5 text-end whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={inspectLoading}
                                    onClick={() => {
                                      void handleInspectClient(client.id);
                                    }}
                                    className="rounded border border-blue-500/40 px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-500/10"
                                  >
                                    {t.saas.adminInspectBtn}
                                  </button>
                                  {client.id !== user.id && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void handleToggleClientStatus(client);
                                      }}
                                      className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                                        client.status === 'active'
                                          ? 'border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                                          : 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                                      }`}
                                    >
                                      {client.status === 'active'
                                        ? t.account.adminSuspendBtn
                                        : t.account.adminActivateBtn}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Admin Client Inspector Drawer Card */}
                  {inspectedClient && (
                    <div className="rounded-md border border-blue-500/40 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {inspectedClient.user.fullName}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 ms-2">
                            {inspectedClient.user.email}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setInspectedClient(null)}
                          className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                        >
                          {t.agents.closePanel}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-3 space-y-1">
                          <div className="font-semibold text-slate-700 dark:text-slate-200">
                            {t.nav.subscriptions} ({inspectedClient.subscriptions.length})
                          </div>
                          {inspectedClient.subscriptions.length === 0 ? (
                            <p className="text-slate-500 dark:text-slate-400">—</p>
                          ) : (
                            inspectedClient.subscriptions.slice(0, 3).map((sub) => (
                              <div key={sub.id} className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                {sub.planCode} · {sub.status} · {formatAmount(sub.monthlyPriceFcfa)}
                              </div>
                            ))
                          )}
                        </div>
                        <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-3 space-y-1">
                          <div className="font-semibold text-slate-700 dark:text-slate-200">
                            {t.nav.agents} ({inspectedClient.agents.length})
                          </div>
                          {inspectedClient.agents.length === 0 ? (
                            <p className="text-slate-500 dark:text-slate-400">—</p>
                          ) : (
                            inspectedClient.agents.slice(0, 5).map((ag) => (
                              <div key={ag.id} className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                                {ag.name} ({ag.status} · {ag.billingState})
                              </div>
                            ))
                          )}
                        </div>
                        <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] p-3 space-y-1">
                          <div className="font-semibold text-slate-700 dark:text-slate-200">
                            {language === 'fr' ? 'Paiements' : 'Payments'} ({inspectedClient.payments.length}) / {t.saas.invoicesTitle} ({inspectedClient.invoices.length})
                          </div>
                          {inspectedClient.payments.length === 0 ? (
                            <p className="text-slate-500 dark:text-slate-400">—</p>
                          ) : (
                            inspectedClient.payments.slice(0, 4).map((p) => (
                              <div key={p.id} className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                                {p.orderReference} · {formatPaymentMethodLabel(p.paymentMethod)} · {formatAmount(p.amountFcfa)} · {p.status}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {adminTab === 'payments' && adminSaasOverview && (
                <div className="space-y-4">
                  {refundNotice && (
                    <div className="rounded border border-blue-500/40 bg-blue-500/10 p-3 text-xs text-blue-700 dark:text-blue-300">
                      {refundNotice}
                    </div>
                  )}

                  {adminSaasOverview.paymentErrors.length > 0 && (
                    <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-rose-700 dark:text-rose-300">
                      <span className="font-semibold">
                        {language === 'fr' ? 'Erreurs / expirations de paiement détectées :' : 'Payment errors / expirations detected:'}{' '}
                        {adminSaasOverview.paymentErrors.length}
                      </span>
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2 pe-3">{t.saas.orderReference}</th>
                          <th className="py-2 pe-3">{t.account.emailLabel}</th>
                          <th className="py-2 pe-3">{t.saas.planLabel}</th>
                          <th className="py-2 pe-3">{language === 'fr' ? 'Moyen / Prestataire' : 'Method / Provider'}</th>
                          <th className="py-2 pe-3 text-end">{t.saas.amountFcfa}</th>
                          <th className="py-2 pe-3">{t.common.status}</th>
                          <th className="py-2 pe-3">{language === 'fr' ? 'Erreur / Réf. remb.' : 'Failure / Refund Ref'}</th>
                          <th className="py-2 pe-3 text-end">{t.common.timestamp}</th>
                          <th className="py-2 text-end">{t.common.action}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {adminSaasOverview.payments.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="py-4 text-center text-slate-500 dark:text-slate-400">
                              {t.common.noResults}
                            </td>
                          </tr>
                        ) : (
                          adminSaasOverview.payments.map((p) => (
                            <tr key={p.id}>
                              <td className="py-2 pe-3 font-mono text-slate-900 dark:text-white whitespace-nowrap">
                                {p.orderReference}
                              </td>
                              <td className="py-2 pe-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {p.userEmail || p.userId}
                              </td>
                              <td className="py-2 pe-3 whitespace-nowrap">
                                {p.planCode} ({p.paymentKind})
                              </td>
                              <td className="py-2 pe-3 whitespace-nowrap">
                                <span className="font-medium text-slate-900 dark:text-white">
                                  {formatPaymentMethodLabel(p.paymentMethod)}
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {' '}
                                  · {formatProviderLabel(p.provider)}
                                </span>
                              </td>
                              <td className="py-2 pe-3 text-end font-mono tabular-nums whitespace-nowrap">
                                {formatAmount(p.amountFcfa)}
                              </td>
                              <td className="py-2 pe-3 font-semibold whitespace-nowrap">
                                <span
                                  className={
                                    p.status === 'succeeded'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : p.status === 'pending'
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : p.status === 'refunded'
                                          ? 'text-blue-600 dark:text-blue-400'
                                          : 'text-rose-600 dark:text-rose-400'
                                  }
                                >
                                  {p.status}
                                </span>
                              </td>
                              <td className="py-2 pe-3 max-w-[200px] truncate">
                                {p.failureReason ? (
                                  <span className="text-rose-600 dark:text-rose-400">{p.failureReason}</span>
                                ) : p.refundReference ? (
                                  <span className="font-mono text-blue-600 dark:text-blue-400">{p.refundReference}</span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-2 pe-3 text-end font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                {formatDateWithLocale(p.paidAt || p.createdAt, {
                                  language,
                                  timezone: settings.timezone,
                                  dateFormat: settings.dateFormat,
                                  includeTime: true,
                                })}
                              </td>
                              <td className="py-2 text-end whitespace-nowrap">
                                {p.status === 'succeeded' ? (
                                  <button
                                    type="button"
                                    disabled={refundBusyId === p.id}
                                    onClick={() => {
                                      void handleRefundPayment(p.id);
                                    }}
                                    className="rounded border border-rose-500/40 px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                                  >
                                    {refundBusyId === p.id
                                      ? '...'
                                      : language === 'fr'
                                        ? 'Rembourser'
                                        : 'Refund'}
                                  </button>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {adminTab === 'invoices' && adminSaasOverview && (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2 pe-3">{t.saas.invoiceNumber}</th>
                        <th className="py-2 pe-3">{t.account.emailLabel}</th>
                        <th className="py-2 pe-3">{t.saas.planLabel}</th>
                        <th className="py-2 pe-3 text-end">{t.saas.amountFcfa}</th>
                        <th className="py-2 pe-3">{t.common.status}</th>
                        <th className="py-2 text-end">{t.common.timestamp}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {adminSaasOverview.invoices.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-slate-500 dark:text-slate-400">
                            {t.common.noResults}
                          </td>
                        </tr>
                      ) : (
                        adminSaasOverview.invoices.map((inv) => (
                          <tr key={inv.id}>
                            <td className="py-2 pe-3 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                              {inv.invoiceNumber}
                            </td>
                            <td className="py-2 pe-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {inv.userEmail || inv.userId}
                            </td>
                            <td className="py-2 pe-3 whitespace-nowrap">
                              {inv.planCode} (+{inv.extraAgentsCount} extra)
                            </td>
                            <td className="py-2 pe-3 text-end font-mono tabular-nums whitespace-nowrap">
                              {formatAmount(inv.totalFcfa)}
                            </td>
                            <td className="py-2 pe-3 font-semibold whitespace-nowrap">
                              <span
                                className={
                                  inv.status === 'paid'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : inv.status === 'pending'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                }
                              >
                                {inv.status}
                              </span>
                            </td>
                            <td className="py-2 text-end font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatDateWithLocale(inv.issuedAt, {
                                language,
                                timezone: settings.timezone,
                                dateFormat: settings.dateFormat,
                                includeTime: true,
                              })}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {adminTab === 'plans' && adminSaasOverview && (
                <div className="space-y-4">
                  {planSaveNotice && (
                    <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                      {planSaveNotice}
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {adminSaasOverview.plans.map((plan) => {
                      const draft = planDrafts[plan.code] || {
                        monthlyPriceFcfa: String(plan.monthlyPriceFcfa),
                        includedAgents: String(plan.includedAgents),
                        extraAgentPriceFcfa: String(plan.extraAgentPriceFcfa),
                      };
                      return (
                        <div
                          key={plan.code}
                          className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1A] p-4 space-y-3 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                              {plan.name} ({plan.code})
                            </span>
                            <span className="font-mono text-blue-600 dark:text-blue-400">
                              {formatFcfa(plan.monthlyPriceFcfa)}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                                {language === 'fr' ? 'Prix mensuel (FCFA)' : 'Monthly (FCFA)'}
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={draft.monthlyPriceFcfa}
                                onChange={(e) =>
                                  setPlanDrafts((prev) => ({
                                    ...prev,
                                    [plan.code]: { ...draft, monthlyPriceFcfa: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                                {language === 'fr' ? 'Agents inclus' : 'Included agents'}
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={draft.includedAgents}
                                onChange={(e) =>
                                  setPlanDrafts((prev) => ({
                                    ...prev,
                                    [plan.code]: { ...draft, includedAgents: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                                {language === 'fr' ? 'Agent suppl. (FCFA)' : 'Extra agent (FCFA)'}
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={draft.extraAgentPriceFcfa}
                                onChange={(e) =>
                                  setPlanDrafts((prev) => ({
                                    ...prev,
                                    [plan.code]: { ...draft, extraAgentPriceFcfa: e.target.value },
                                  }))
                                }
                                className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1729] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void handleSavePlanConfig(plan);
                            }}
                            className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                          >
                            {t.common.save}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {adminTab === 'logs' && (
                <div className="space-y-6">
                  {adminSaasOverview && (
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                          <ShieldAlert className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                          <span>
                            {language === 'fr'
                              ? 'Journal des activités administratives'
                              : 'Admin Activity Logs'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          {language === 'fr'
                            ? 'Modifications tarifaires, changements de rôles, statuts comptes et remboursements.'
                            : 'Pricing updates, role changes, account statuses, and payment refunds.'}
                        </p>
                      </div>

                      {adminSaasOverview.adminActivityLogs.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {t.common.noResults}
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-start text-xs">
                            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                              <tr>
                                <th className="py-2 pe-3">{language === 'fr' ? 'Administrateur' : 'Admin'}</th>
                                <th className="py-2 pe-3">{t.common.action}</th>
                                <th className="py-2 pe-3">{language === 'fr' ? 'Cible' : 'Target'}</th>
                                <th className="py-2 pe-3">{language === 'fr' ? 'Résumé' : 'Summary'}</th>
                                <th className="py-2 text-end">{t.common.timestamp}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {adminSaasOverview.adminActivityLogs.slice(0, 20).map((act) => (
                                <tr key={act.id}>
                                  <td className="py-2 pe-3 text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                    {act.adminEmail}
                                  </td>
                                  <td className="py-2 pe-3 font-mono font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                                    {act.actionType}
                                  </td>
                                  <td className="py-2 pe-3 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                    {act.targetId || '—'}
                                  </td>
                                  <td className="py-2 pe-3 text-slate-600 dark:text-slate-300">
                                    {act.summary}
                                  </td>
                                  <td className="py-2 text-end font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                    {formatDateWithLocale(act.createdAt, {
                                      language,
                                      timezone: settings.timezone,
                                      dateFormat: settings.dateFormat,
                                      includeTime: true,
                                    })}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                        <FileText className="h-4 w-4 text-blue-500" aria-hidden="true" />
                        <span>{t.account.adminAuditLogsTitle}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        {t.account.adminAuditLogsSubtitle}
                      </p>
                    </div>

                    {adminAuditLogs.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.account.adminAuditLogsEmpty}
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-start text-xs">
                          <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                            <tr>
                              <th className="py-2 pe-3">{t.account.emailLabel}</th>
                              <th className="py-2 pe-3">{t.common.requestId}</th>
                              <th className="py-2 pe-3">{t.common.agent}</th>
                              <th className="py-2 pe-3">{t.common.action}</th>
                              <th className="py-2 pe-3">{t.common.decision}</th>
                              <th className="py-2 text-end">{t.common.timestamp}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {adminAuditLogs.slice(0, 20).map((entry) => (
                              <tr key={`${entry.userId}-${entry.logId}-${entry.requestId}`}>
                                <td className="py-2 pe-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                  {entry.userEmail}
                                </td>
                                <td className="py-2 pe-3 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  {entry.requestId}
                                </td>
                                <td className="py-2 pe-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                                  {entry.agentName}
                                </td>
                                <td className="py-2 pe-3 text-slate-600 dark:text-slate-300">
                                  {entry.requestedAction}
                                </td>
                                <td className="py-2 pe-3 font-mono font-semibold whitespace-nowrap">
                                  <span
                                    className={
                                      entry.decision === 'ALLOW'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : entry.decision === 'BLOCK'
                                          ? 'text-rose-600 dark:text-rose-400'
                                          : 'text-amber-600 dark:text-amber-400'
                                    }
                                  >
                                    {entry.decision}
                                  </span>
                                </td>
                                <td className="py-2 text-end font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                  {formatDateWithLocale(entry.timestamp, {
                                    language,
                                    timezone: settings.timezone,
                                    dateFormat: settings.dateFormat,
                                    includeTime: true,
                                  })}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
