import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Globe2,
  Lock,
  Moon,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import heroGlobalImg from '../../assets/images/mf_hero_global_1797778582924.jpg';
import catServicesImg from '../../assets/images/mf_cat_services_1797778582585.jpg';
import catMissionsImg from '../../assets/images/mf_cat_missions_1797778582468.jpg';
import catShopImg from '../../assets/images/mf_cat_shop_1797778583319.jpg';
import { apiRequest } from '../../lib/apiClient';
import { MoneyFlowLogo } from '../components/MoneyFlowLogo';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useMoneyFlow } from '../context/MoneyFlowContext';
import { MF_CATEGORIES_LIST, MF_LANGUAGES, type MfLang } from '../i18n';

interface PublicPreviewStats {
  servicesCount: number;
  missionsCount: number;
  productsCount: number;
}

export const LandingPage: React.FC = () => {
  const { settings, user, theme, setTheme, lang, setLang, navigate, showToast, t } = useMoneyFlow();
  const [counts, setCounts] = useState<PublicPreviewStats>({
    servicesCount: 0,
    missionsCount: 0,
    productsCount: 0,
  });
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [legalModal, setLegalModal] = useState<'tos' | 'privacy' | null>(null);
  const [contactForm, setContactForm] = useState({ fullName: '', email: '', subject: '', message: '' });
  const [sendingContact, setSendingContact] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ services: unknown[] }>('/api/mf/services'),
      apiRequest<{ missions: unknown[] }>('/api/mf/missions'),
      apiRequest<{ products: unknown[] }>('/api/mf/products'),
    ]).then(([s, m, p]) => {
      if (!active) return;
      setCounts({
        servicesCount: s.ok && Array.isArray(s.data?.services) ? s.data.services.length : 0,
        missionsCount: m.ok && Array.isArray(m.data?.missions) ? m.data.missions.length : 0,
        productsCount: p.ok && Array.isArray(p.data?.products) ? p.data.products.length : 0,
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingContact(true);
    const res = await apiRequest('/api/mf/public/contact', {
      method: 'POST',
      body: JSON.stringify(contactForm),
    });
    setSendingContact(false);
    if (!res.ok) {
      showToast(res.error || 'Échec de l’envoi du message.', 'error');
      return;
    }
    setContactForm({ fullName: '', email: '', subject: '', message: '' });
    showToast('Votre message a bien été transmis à notre équipe.', 'success');
  };

  const faqItems = [
    {
      q: 'Puis-je être à la fois client et vendeur sur MONEYFLOW GLOBAL ?',
      a: 'Oui. Un seul compte vous permet de commander des services, publier des missions, proposer vos propres compétences et vendre des produits numériques.',
    },
    {
      q: 'Quels moyens de paiement sont pris en charge ?',
      a: 'Uniquement trois solutions fiables : PayPal (paiements internationaux EUR/USD), Wave (FCFA) et Orange Money (FCFA). Aucun faux paiement n’est simulé : les transactions sont vérifiées côté serveur.',
    },
    {
      q: 'Comment fonctionne la protection des commandes et le portefeuille ?',
      a: 'Les paiements financés sont inscrits dans un registre comptable traçable. Les fonds vendeur sont placés en attente jusqu’à la validation de la livraison par le client.',
    },
    {
      q: 'Les retraits vendeur sont-ils automatiques ?',
      a: 'Les demandes de retrait (PayPal, Wave, Orange Money) sont vérifiées par l’administration et enregistrées dans votre historique. L’exécution automatique nécessite l’activation officielle des API de versement (payouts) du fournisseur.',
    },
    {
      q: 'Comment fonctionne l’assistant IA intégré ?',
      a: 'Il s’appuie sur un modèle IA côté serveur pour rédiger vos annonces, améliorer vos descriptions, traduire vos offres ou préparer vos candidatures, avec un suivi de quota par compte.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#172033] dark:bg-[#101B35] dark:text-white flex flex-col">
      {/* 3-zone top navigation bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-[#101B35]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="cursor-pointer text-left shrink-0"
          >
            <MoneyFlowLogo
              platformName={settings.platformName}
              logoUrl={settings.logoUrl}
              slogan={settings.slogan}
            />
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-slate-600 dark:text-slate-200">
            <a href="#services" className="hover:text-[#16C7B2] transition whitespace-nowrap shrink-0">
              {t('nav_services')}
            </a>
            <a href="#missions" className="hover:text-[#16C7B2] transition whitespace-nowrap shrink-0">
              {t('nav_missions')}
            </a>
            <a href="#shop" className="hover:text-[#16C7B2] transition whitespace-nowrap shrink-0">
              {t('nav_shop')}
            </a>
            <a href="#how" className="hover:text-[#16C7B2] transition whitespace-nowrap shrink-0">
              {t('nav_how')}
            </a>
            <a href="#faq" className="hover:text-[#16C7B2] transition whitespace-nowrap shrink-0">
              {t('nav_faq')}
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton label="App" className="hidden sm:inline-flex" />
            <select
              aria-label="Langue"
              value={lang}
              onChange={(e) => setLang(e.target.value as MfLang)}
              className="hidden sm:block rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#162344] px-2 py-1.5 text-xs font-semibold text-[#172033] dark:text-white focus:outline-none focus:border-[#16C7B2]"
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
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#162344] text-slate-700 dark:text-slate-200 hover:border-[#16C7B2] transition cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-[#D9AD57]" /> : <Moon className="h-4 w-4" />}
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => navigate('client-dashboard')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16C7B2] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#101B35] hover:bg-[#13B29F] transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{t('nav_dashboard')}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate('login')}
                  className="rounded-lg border border-slate-300 dark:border-white/20 px-3 py-2 text-xs sm:text-sm font-bold text-[#101B35] dark:text-white hover:border-[#16C7B2] transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('nav_login')}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('register')}
                  className="hidden sm:inline-flex rounded-lg bg-[#16C7B2] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#101B35] hover:bg-[#13B29F] transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('nav_register')}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero section */}
        <section className="relative overflow-hidden bg-[#101B35] text-white">
          <img
            src={heroGlobalImg}
            alt="MONEYFLOW GLOBAL international collaboration"
            className="absolute inset-0 h-full w-full object-cover opacity-45"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101B35] via-[#101B35]/88 to-[#101B35]/55" />
          <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8 lg:py-28">
            <div className="max-w-3xl">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#D9AD57] mb-4">
                {t('hero_badge')} · {settings.slogan}
              </p>
              <h1 className="font-display text-3xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight leading-[1.08] text-white">
                {t('hero_title')}
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-200 max-w-2xl leading-relaxed">
                {t('hero_sub')}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => navigate(user ? 'client-dashboard' : 'register')}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#16C7B2] px-6 py-3.5 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] transition cursor-pointer"
                >
                  <span>{t('hero_cta_primary')}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('client-services')}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-bold text-white hover:bg-white/15 backdrop-blur-sm transition cursor-pointer"
                >
                  <span>{t('hero_cta_secondary')}</span>
                </button>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-300">
                <span>PayPal (EUR / USD)</span>
                <span className="text-[#16C7B2]">·</span>
                <span>Wave (FCFA)</span>
                <span className="text-[#16C7B2]">·</span>
                <span>Orange Money (FCFA)</span>
                <span className="text-[#16C7B2]">·</span>
                <span>Multi-langues & RTL</span>
              </div>
            </div>
          </div>
        </section>

        {/* Three Pillars: Services, Missions, Digital Shop */}
        <section id="services" className="scroll-mt-20 mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#16C7B2]">
                Écosystème complet
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-[#101B35] dark:text-white">
                Services, missions et produits numériques
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md">
              Un seul compte donne accès à l’espace client, à l’espace vendeur, au portefeuille et à l’assistant IA.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344]">
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#101B35]">
                <img
                  src={catServicesImg}
                  alt="Marketplace de services internationaux"
                  className="h-full w-full object-cover group-hover:scale-105 transition duration-500"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="flex flex-1 flex-col p-6">
                <div className="flex items-center justify-between text-xs font-bold text-[#16C7B2] mb-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Globe2 className="h-3.5 w-3.5" /> Marketplace
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-300">
                    {counts.servicesCount} actif(s)
                  </span>
                </div>
                <h3 className="font-display text-xl font-extrabold text-[#101B35] dark:text-white">
                  Services professionnels
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 flex-1">
                  13 catégories mondiales : graphisme, programmation, développement web, rédaction, traduction, marketing, montage vidéo, conseil et plus.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('client-services')}
                  className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#0F9A8A] dark:text-[#16C7B2] hover:underline cursor-pointer"
                >
                  Explorer le catalogue <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </article>

            <article
              id="missions"
              className="scroll-mt-20 group flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344]"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#101B35]">
                <img
                  src={catMissionsImg}
                  alt="Missions professionnelles entreprises et freelances"
                  className="h-full w-full object-cover group-hover:scale-105 transition duration-500"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="flex flex-1 flex-col p-6">
                <div className="flex items-center justify-between text-xs font-bold text-[#D9AD57] mb-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="h-3.5 w-3.5" /> Missions
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-300">
                    {counts.missionsCount} ouverte(s)
                  </span>
                </div>
                <h3 className="font-display text-xl font-extrabold text-[#101B35] dark:text-white">
                  Missions pour entreprises
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 flex-1">
                  Publiez un besoin précis avec budget et échéance, comparez les candidatures et sélectionnez le meilleur talent avec suivi de livraison.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('client-missions')}
                  className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#0F9A8A] dark:text-[#16C7B2] hover:underline cursor-pointer"
                >
                  Voir les missions <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </article>

            <article
              id="shop"
              className="scroll-mt-20 group flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344]"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#101B35]">
                <img
                  src={catShopImg}
                  alt="Boutique numérique ebooks templates formations"
                  className="h-full w-full object-cover group-hover:scale-105 transition duration-500"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="flex flex-1 flex-col p-6">
                <div className="flex items-center justify-between text-xs font-bold text-[#16C7B2] mb-2">
                  <span className="inline-flex items-center gap-1.5">
                    <ShoppingBag className="h-3.5 w-3.5" /> Boutique
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-300">
                    {counts.productsCount} ressource(s)
                  </span>
                </div>
                <h3 className="font-display text-xl font-extrabold text-[#101B35] dark:text-white">
                  Produits numériques
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 flex-1">
                  Achetez et vendez des PDF, ebooks, formations, modèles et ressources digitales avec téléchargement sécurisé et contrôle de quota.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('shop')}
                  className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#0F9A8A] dark:text-[#16C7B2] hover:underline cursor-pointer"
                >
                  Ouvrir la boutique <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </article>
          </div>

          {/* Categories strip */}
          <div className="mt-10 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6">
            <h3 className="text-sm font-bold text-[#101B35] dark:text-white mb-4">
              13 catégories professionnelles disponibles
            </h3>
            <div className="flex flex-wrap gap-2">
              {MF_CATEGORIES_LIST.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => navigate('client-services')}
                  className="rounded-lg border border-slate-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#101B35] px-3 py-1.5 text-xs font-semibold text-[#172033] dark:text-slate-200 hover:border-[#16C7B2] hover:text-[#16C7B2] transition cursor-pointer"
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* How it works & Security */}
        <section id="how" className="scroll-mt-20 bg-white dark:bg-[#162344]/60 border-y border-slate-200 dark:border-white/10">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#16C7B2]">
                  Simple et transparent
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-[#101B35] dark:text-white">
                  Comment fonctionne MONEYFLOW GLOBAL ?
                </h2>
                <div className="mt-8 space-y-6">
                  {[
                    {
                      step: '01',
                      title: 'Créez votre compte unique',
                      desc: 'Activez votre adresse e-mail par code OTP sécurisé. Votre compte vous permet d’acheter comme client et de vendre comme prestataire.',
                    },
                    {
                      step: '02',
                      title: 'Publiez ou commandez en toute clarté',
                      desc: 'Prix affichés dans votre devise (XOF, EUR, USD, GBP), délais définis, brief structuré et messagerie privée intégrée.',
                    },
                    {
                      step: '03',
                      title: 'Validez et suivez vos revenus réels',
                      desc: 'Une fois la livraison validée, les fonds nets après commission sont inscrits dans votre portefeuille comptable et éligibles au retrait.',
                    },
                  ].map((item) => (
                    <div key={item.step} className="flex gap-4">
                      <span className="font-mono text-sm font-extrabold text-[#16C7B2] pt-0.5 tabular-nums shrink-0">
                        {item.step}
                      </span>
                      <div>
                        <h3 className="font-display text-base font-bold text-[#101B35] dark:text-white">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  {
                    icon: ShieldCheck,
                    title: 'Paiements vérifiés serveur',
                    desc: 'PayPal, Wave et Orange Money uniquement, avec protection anti-fraude et zéro paiement simulé.',
                  },
                  {
                    icon: Wallet,
                    title: 'Registre comptable réel',
                    desc: 'Solde disponible, revenus en attente, commissions et historique intégral de chaque mouvement.',
                  },
                  {
                    icon: Sparkles,
                    title: 'Assistant IA intégré',
                    desc: 'Rédigez vos annonces, traduisez vos offres et préparez vos candidatures avec quotas suivis.',
                  },
                  {
                    icon: Lock,
                    title: 'Sécurité & confidentialité',
                    desc: 'Sessions protégées, CSRF, contrôles d’accès RBAC, export de données et journaux d’audit.',
                  },
                ].map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.title}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#101B35] p-5"
                    >
                      <Icon className="h-5 w-5 text-[#16C7B2] mb-3" />
                      <h3 className="font-display text-sm font-bold text-[#101B35] dark:text-white">
                        {feat.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {feat.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* FAQ & Contact */}
        <section id="faq" className="scroll-mt-20 mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white mb-6">
                Questions fréquentes
              </h2>
              <div className="space-y-3">
                {faqItems.map((item, idx) => (
                  <div
                    key={item.q}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-[#101B35] dark:text-white cursor-pointer"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-[#16C7B2] shrink-0 transition-transform ${
                          openFaq === idx ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {openFaq === idx && (
                      <div className="border-t border-slate-100 dark:border-white/10 px-5 py-3.5 text-sm text-slate-600 dark:text-slate-300">
                        {item.a}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 sm:p-8">
              <h2 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
                Contactez-nous
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                Une question commerciale ou technique ? Écrivez directement à l’équipe {settings.platformName}.
              </p>
              <form onSubmit={handleContactSubmit} className="mt-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    required
                    type="text"
                    placeholder="Nom complet"
                    value={contactForm.fullName}
                    onChange={(e) => setContactForm((f) => ({ ...f, fullName: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                  />
                  <input
                    required
                    type="email"
                    placeholder="Adresse e-mail"
                    value={contactForm.email}
                    onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                  />
                </div>
                <input
                  required
                  type="text"
                  placeholder="Objet de votre message"
                  value={contactForm.subject}
                  onChange={(e) => setContactForm((f) => ({ ...f, subject: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                />
                <textarea
                  required
                  rows={4}
                  placeholder="Votre message..."
                  value={contactForm.message}
                  onChange={(e) => setContactForm((f) => ({ ...f, message: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3.5 py-2.5 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingContact}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] disabled:opacity-60 transition cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  <span>{sendingContact ? 'Envoi...' : 'Envoyer le message'}</span>
                </button>
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#101B35] text-slate-300 border-t border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-8 border-b border-white/10">
            <MoneyFlowLogo
              inverted
              showTagline
              platformName={settings.platformName}
              logoUrl={settings.logoUrl}
              slogan={settings.slogan}
            />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setLegalModal('tos')}
                className="hover:text-[#16C7B2] transition cursor-pointer"
              >
                Conditions d’utilisation
              </button>
              <button
                type="button"
                onClick={() => setLegalModal('privacy')}
                className="hover:text-[#16C7B2] transition cursor-pointer"
              >
                Politique de confidentialité
              </button>
              <button
                type="button"
                onClick={() => navigate('login')}
                className="hover:text-[#16C7B2] transition cursor-pointer"
              >
                {t('nav_login')}
              </button>
              <button
                type="button"
                onClick={() => navigate('register')}
                className="hover:text-[#16C7B2] transition cursor-pointer"
              >
                {t('nav_register')}
              </button>
            </div>
          </div>
          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <p className="font-semibold text-slate-200">{t('copyright')}</p>
            <p className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#16C7B2]" />
              <span>Propriétaire : {settings.creatorName}</span>
            </p>
          </div>
        </div>
      </footer>

      {legalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344] p-6 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-extrabold text-[#101B35] dark:text-white">
                {legalModal === 'tos' ? 'Conditions générales d’utilisation' : 'Politique de confidentialité'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-line">
              {legalModal === 'tos'
                ? settings.tosText ||
                  'Conditions générales de MONEYFLOW GLOBAL — Créé par Adama Watt.'
                : settings.privacyText ||
                  'Politique de confidentialité de MONEYFLOW GLOBAL — Vos données personnelles sont protégées.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
