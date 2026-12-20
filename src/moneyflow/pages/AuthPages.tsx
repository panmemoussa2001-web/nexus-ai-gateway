import React, { useState } from 'react';
import { ArrowLeft, KeyRound, MailCheck, Shield } from 'lucide-react';
import { apiRequest, setInMemorySessionToken } from '../../lib/apiClient';
import { COUNTRIES } from '../../../shared/countries';
import { MoneyFlowLogo } from '../components/MoneyFlowLogo';
import { useMoneyFlow } from '../context/MoneyFlowContext';

export const AuthPages: React.FC<{ mode: 'login' | 'register' | 'verify' | 'forgot' }> = ({ mode }) => {
  const {
    settings,
    navigate,
    refreshSession,
    showToast,
    pendingVerifyEmail,
    setPendingVerifyEmail,
    t,
  } = useMoneyFlow();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(pendingVerifyEmail);
  const [country, setCountry] = useState('SN');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [code, setCode] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    const res = await apiRequest<{ sessionToken?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, rememberMe }),
    });
    setSubmitting(false);
    if (!res.ok) {
      if (res.code === 'EMAIL_NOT_VERIFIED') {
        setPendingVerifyEmail(email);
        navigate('verify');
        showToast('Veuillez vérifier votre adresse e-mail avec le code reçu.', 'info');
        return;
      }
      setErrorMsg(res.error || 'Identifiants invalides.');
      return;
    }
    if (res.data?.sessionToken) {
      setInMemorySessionToken(res.data.sessionToken);
    }
    await refreshSession();
    showToast('Connexion réussie.', 'success');
    navigate('client-dashboard');
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (password !== confirmPassword) {
      setErrorMsg('Les mots de passe ne correspondent pas.');
      return;
    }
    setSubmitting(true);
    const res = await apiRequest<{ emailDelivery?: { delivered: boolean; detail?: string } }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          phone,
          country,
          password,
          confirmPassword,
          termsAccepted,
          verificationChannel: 'email',
        }),
      }
    );
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Impossible de créer le compte.');
      return;
    }
    setPendingVerifyEmail(email);
    const deliveryNote =
      res.data?.emailDelivery?.delivered === false
        ? 'Compte créé. Remarque : aucun service d’envoi e-mail (Resend/Brevo) n’est configuré pour livrer le code OTP.'
        : 'Un code de vérification à 6 chiffres a été envoyé à votre adresse e-mail.';
    showToast(deliveryNote, res.data?.emailDelivery?.delivered === false ? 'info' : 'success');
    navigate('verify');
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    const res = await apiRequest<{ sessionToken?: string }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Code de vérification invalide ou expiré.');
      return;
    }
    if (res.data?.sessionToken) {
      setInMemorySessionToken(res.data.sessionToken);
    }
    await refreshSession();
    showToast('Adresse e-mail vérifiée. Bienvenue sur MONEYFLOW GLOBAL !', 'success');
    navigate('client-dashboard');
  };

  const handleResend = async () => {
    setErrorMsg('');
    setInfoMsg('');
    const res = await apiRequest<{ delivered?: boolean; deliveryDetail?: string }>(
      '/api/auth/resend-verification',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    );
    if (!res.ok) {
      setErrorMsg(res.error || 'Impossible de renvoyer le code.');
      return;
    }
    setInfoMsg(
      res.data?.delivered === false
        ? res.data.deliveryDetail || 'Service e-mail non configuré : impossible d’envoyer réellement l’OTP.'
        : 'Nouveau code OTP envoyé par e-mail.'
    );
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);
    if (resetStep === 'request') {
      const res = await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setSubmitting(false);
      if (!res.ok) {
        setErrorMsg(res.error || 'Impossible de traiter la demande.');
        return;
      }
      setResetStep('confirm');
      setInfoMsg('Si ce compte existe, un code de réinitialisation a été envoyé par e-mail.');
      return;
    }
    const res = await apiRequest('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, code, newPassword: password, confirmPassword }),
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Code invalide ou expiré.');
      return;
    }
    showToast('Mot de passe mis à jour. Connectez-vous.', 'success');
    navigate('login');
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] dark:bg-[#101B35] flex flex-col justify-between p-4 sm:p-6">
      <div className="mx-auto w-full max-w-md pt-6">
        <button
          type="button"
          onClick={() => navigate('landing')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#16C7B2] transition mb-6 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Retour à l’accueil
        </button>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 sm:p-8 shadow-sm">
          <div className="mb-6">
            <MoneyFlowLogo
              platformName={settings.platformName}
              logoUrl={settings.logoUrl}
              showTagline
              slogan={settings.slogan}
            />
          </div>

          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            {mode === 'login' && 'Connexion'}
            {mode === 'register' && 'Créer un compte'}
            {mode === 'verify' && 'Vérifier votre e-mail'}
            {mode === 'forgot' && 'Récupération du compte'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
            {mode === 'login' && 'Accédez à votre espace client, vendeur et portefeuille.'}
            {mode === 'register' && 'Un seul compte pour acheter, vendre et gérer vos missions.'}
            {mode === 'verify' && 'Saisissez le code à 6 chiffres envoyé à votre adresse e-mail.'}
            {mode === 'forgot' && 'Réinitialisez votre mot de passe par code OTP e-mail.'}
          </p>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="mt-4 rounded-lg border border-[#16C7B2]/40 bg-[#16C7B2]/10 px-3.5 py-2.5 text-xs font-semibold text-[#0F9A8A] dark:text-[#16C7B2]">
              {infoMsg}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#172033] dark:text-slate-200 mb-1.5">
                  Adresse e-mail
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172033] dark:text-slate-200 mb-1.5">
                  Mot de passe
                </label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Rester connecté
                </label>
                <button
                  type="button"
                  onClick={() => navigate('forgot')}
                  className="font-bold text-[#0F9A8A] dark:text-[#16C7B2] hover:underline cursor-pointer"
                >
                  Mot de passe oublié ?
                </button>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#16C7B2] py-3 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] disabled:opacity-60 transition cursor-pointer"
              >
                {submitting ? 'Connexion...' : 'Se connecter'}
              </button>
              <p className="text-center text-xs text-slate-500 dark:text-slate-300">
                Pas encore de compte ?{' '}
                <button
                  type="button"
                  onClick={() => navigate('register')}
                  className="font-bold text-[#0F9A8A] dark:text-[#16C7B2] hover:underline cursor-pointer"
                >
                  Créer un compte
                </button>
              </p>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="mt-6 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#172033] dark:text-slate-200 mb-1">
                  Nom complet
                </label>
                <input
                  required
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172033] dark:text-slate-200 mb-1">
                  Adresse e-mail
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#172033] dark:text-slate-200 mb-1">
                    Pays
                  </label>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                  >
                    {COUNTRIES.slice(0, 60).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.nameFr} ({c.dialCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172033] dark:text-slate-200 mb-1">
                    Téléphone (optionnel)
                  </label>
                  <input
                    type="tel"
                    placeholder="+221..."
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#172033] dark:text-slate-200 mb-1">
                    Mot de passe
                  </label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172033] dark:text-slate-200 mb-1">
                    Confirmation
                  </label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Vérification par SMS indisponible. Utilisez votre adresse email.
              </p>
              <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  required
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  J’accepte les conditions d’utilisation et la politique de confidentialité de {settings.platformName}.
                </span>
              </label>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#16C7B2] py-3 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] disabled:opacity-60 transition cursor-pointer"
              >
                {submitting ? 'Création...' : 'Créer mon compte'}
              </button>
              <p className="text-center text-xs text-slate-500 dark:text-slate-300">
                Déjà inscrit ?{' '}
                <button
                  type="button"
                  onClick={() => navigate('login')}
                  className="font-bold text-[#0F9A8A] dark:text-[#16C7B2] hover:underline cursor-pointer"
                >
                  Se connecter
                </button>
              </p>
            </form>
          )}

          {mode === 'verify' && (
            <form onSubmit={handleVerify} className="mt-6 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#16C7B2]">
                <MailCheck className="h-4 w-4" />
                <span>Code OTP e-mail à 6 chiffres</span>
              </div>
              <input
                required
                type="email"
                placeholder="Votre adresse e-mail"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
              />
              <input
                required
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-3 text-center font-mono text-xl font-bold tracking-[0.4em] text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#16C7B2] py-3 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] transition cursor-pointer"
              >
                {submitting ? 'Vérification...' : 'Vérifier mon compte'}
              </button>
              <button
                type="button"
                onClick={handleResend}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 py-2.5 text-xs font-bold text-[#101B35] dark:text-slate-200 hover:border-[#16C7B2] transition cursor-pointer"
              >
                Renvoyer le code par e-mail
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgot} className="mt-6 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#D9AD57]">
                <KeyRound className="h-4 w-4" />
                <span>Réinitialisation sécurisée</span>
              </div>
              <input
                required
                type="email"
                placeholder="Adresse e-mail"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
              />
              {resetStep === 'confirm' && (
                <>
                  <input
                    required
                    type="text"
                    maxLength={6}
                    placeholder="Code OTP à 6 chiffres"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 font-mono text-sm tracking-[0.25em] text-[#172033] dark:text-white"
                  />
                  <input
                    required
                    type="password"
                    minLength={8}
                    placeholder="Nouveau mot de passe"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white"
                  />
                  <input
                    required
                    type="password"
                    minLength={8}
                    placeholder="Confirmer le nouveau mot de passe"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white"
                  />
                </>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#16C7B2] py-3 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] transition cursor-pointer"
              >
                {resetStep === 'request' ? 'Envoyer le code' : 'Mettre à jour le mot de passe'}
              </button>
              <button
                type="button"
                onClick={() => navigate('login')}
                className="w-full text-xs font-bold text-slate-500 dark:text-slate-300 hover:text-[#16C7B2] cursor-pointer"
              >
                Retour à la connexion
              </button>
            </form>
          )}
        </div>

        <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Shield className="h-3.5 w-3.5 text-[#16C7B2]" />
          <span>{t('copyright')}</span>
        </p>
      </div>
    </div>
  );
};
