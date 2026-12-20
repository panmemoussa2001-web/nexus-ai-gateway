import React, { useEffect, useState } from 'react';
import { Heart, MessageSquare, Search, Star, X } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';
import { MF_CATEGORIES_LIST } from '../i18n';

interface ServiceItem {
  id: string;
  sellerUserId: string;
  sellerName: string;
  sellerBusinessName: string;
  sellerCountry: string;
  title: string;
  description: string;
  category: string;
  priceFcfa: number;
  deliveryDays: number;
  imageUrl: string;
  conditions: string;
  avgRating: number;
  reviewCount: number;
  isFavorite?: boolean;
}

interface FreelancerItem {
  userId: string;
  fullName: string;
  businessName: string;
  country: string;
  city: string;
  sellerDescription: string;
  skills: string[];
  categories: string[];
  availability: string;
  responseTime: string;
  hourlyRateFcfa: number;
  servicesCount: number;
  avgRating: number;
  reviewCount: number;
}

export const MarketplacePage: React.FC<{ mode: 'services' | 'freelancers' }> = ({ mode }) => {
  const { user, settings, navigate, showToast, fmt } = useMoneyFlow();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState('newest');
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [freelancers, setFreelancers] = useState<FreelancerItem[]>([]);
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const [brief, setBrief] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [provider, setProvider] = useState<'wave' | 'orange_money' | 'paypal' | 'wallet'>('wave');
  const [ordering, setOrdering] = useState(false);

  const loadList = async () => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (category !== 'all') qs.set('category', category);
    if (mode === 'services') {
      qs.set('sort', sort);
      const res = await apiRequest<{ services: ServiceItem[] }>(`/api/mf/services?${qs}`);
      if (res.ok && res.data?.services) setServices(res.data.services);
    } else {
      const res = await apiRequest<{ freelancers: FreelancerItem[] }>(`/api/mf/freelancers?${qs}`);
      if (res.ok && res.data?.freelancers) setFreelancers(res.data.freelancers);
    }
  };

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, category, sort]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadList();
  };

  const handleToggleFav = async (serviceId: string) => {
    if (!user) {
      navigate('login');
      return;
    }
    const res = await apiRequest<{ isFavorite: boolean }>('/api/mf/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ itemType: 'service', itemId: serviceId }),
    });
    if (res.ok) {
      setServices((prev) =>
        prev.map((s) => (s.id === serviceId ? { ...s, isFavorite: res.data?.isFavorite } : s))
      );
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('login');
      return;
    }
    if (!selectedService) return;
    setOrdering(true);
    const res = await apiRequest<{ order: { orderRef: string; status: string } }>('/api/mf/orders', {
      method: 'POST',
      body: JSON.stringify({
        serviceId: selectedService.id,
        brief,
        promoCode,
        paymentProvider: provider,
      }),
    });
    setOrdering(false);
    if (!res.ok) {
      showToast(res.error || 'Échec de création de commande.', 'error');
      return;
    }
    const msg =
      res.data?.order?.status === 'in_progress'
        ? `Commande ${res.data.order.orderRef} payée via portefeuille et lancée !`
        : `Commande ${res.data?.order?.orderRef} créée en attente de confirmation ${provider}.`;
    showToast(msg, 'success');
    setSelectedService(null);
    setBrief('');
    setPromoCode('');
    navigate('client-orders');
  };

  const handleContactSeller = async (peerUserId: string, subject: string) => {
    if (!user) {
      navigate('login');
      return;
    }
    const res = await apiRequest('/api/mf/conversations', {
      method: 'POST',
      body: JSON.stringify({ peerUserId, subject }),
    });
    if (res.ok) navigate('client-messages');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            {mode === 'services' ? 'Marketplace internationale de services' : 'Trouver des freelances'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-300">
            {mode === 'services'
              ? '13 catégories professionnelles · Paiements vérifiés PayPal, Wave et Orange Money.'
              : 'Découvrez les profils publics de vendeurs et prestataires inscrits.'}
          </p>
        </div>
        {mode === 'services' && (
          <button
            type="button"
            onClick={() => navigate(user ? 'seller-add-service' : 'register')}
            className="rounded-xl bg-[#D9AD57] px-4 py-2 text-xs font-extrabold text-[#101B35] hover:opacity-90 cursor-pointer"
          >
            Publier un service
          </button>
        )}
      </div>

      {/* Filters */}
      <form
        onSubmit={handleSearchSubmit}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-4"
      >
        <div className="md:col-span-5 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Rechercher un service, compétence, mot-clé..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] pl-9 pr-3 py-2 text-sm text-[#172033] dark:text-white focus:border-[#16C7B2] focus:outline-none"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="md:col-span-3 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm text-[#172033] dark:text-white"
        >
          <option value="all">Toutes les catégories</option>
          {MF_CATEGORIES_LIST.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {mode === 'services' && (
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="md:col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm text-[#172033] dark:text-white"
          >
            <option value="newest">Plus récents</option>
            <option value="price_asc">Prix croissant</option>
            <option value="price_desc">Prix décroissant</option>
            <option value="delivery">Délai rapide</option>
            <option value="rating">Mieux notés</option>
          </select>
        )}
        <button
          type="submit"
          className={`${mode === 'services' ? 'md:col-span-2' : 'md:col-span-4'} rounded-lg bg-[#16C7B2] py-2 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] cursor-pointer`}
        >
          Filtrer
        </button>
      </form>

      {mode === 'services' ? (
        services.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center">
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Aucun service publié correspondant à votre recherche.
            </p>
            <button
              type="button"
              onClick={() => navigate(user ? 'seller-add-service' : 'register')}
              className="mt-4 rounded-xl bg-[#16C7B2] px-4 py-2 text-xs font-extrabold text-[#101B35] cursor-pointer"
            >
              Publier le premier service
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {services.map((s) => (
              <article
                key={s.id}
                className="flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] overflow-hidden"
              >
                {s.imageUrl ? (
                  <img
                    src={s.imageUrl}
                    alt={s.title}
                    className="h-44 w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="h-28 bg-gradient-to-br from-[#101B35] to-[#1D2D54] px-5 flex items-end pb-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#16C7B2]">
                      {s.category}
                    </span>
                  </div>
                )}
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-[#101B35] dark:text-white line-clamp-2">
                      {s.title}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleToggleFav(s.id)}
                      aria-label="Ajouter aux favoris"
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                    >
                      <Heart className={`h-4 w-4 ${s.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-300 line-clamp-2 flex-1">
                    {s.description}
                  </p>
                  <div className="mt-4 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="truncate font-semibold">{s.sellerBusinessName || s.sellerName}</span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      <Star className="h-3.5 w-3.5 text-[#D9AD57]" />
                      {s.reviewCount > 0 ? `${s.avgRating} (${s.reviewCount})` : 'Nouveau'}
                    </span>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] text-slate-400">Délai : {s.deliveryDays}j</p>
                      <p className="font-display text-lg font-extrabold tabular-nums text-[#16C7B2]">
                        {fmt(s.priceFcfa)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedService(s)}
                      className="rounded-lg bg-[#16C7B2] px-3.5 py-2 text-xs font-extrabold text-[#101B35] hover:bg-[#13B29F] cursor-pointer"
                    >
                      Commander
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )
      ) : freelancers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center">
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            Aucun freelance public trouvé pour ces critères.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {freelancers.map((f) => (
            <div
              key={f.userId}
              className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5 flex flex-col justify-between"
            >
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#101B35] dark:text-white">
                  {f.businessName || f.fullName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {[f.city, f.country].filter(Boolean).join(', ') || 'International'} · Réponse {f.responseTime}
                </p>
                <p className="mt-3 text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                  {f.sellerDescription || 'Prestataire professionnel disponible sur MONEYFLOW GLOBAL.'}
                </p>
                {f.skills.length > 0 && (
                  <p className="mt-3 text-[11px] font-semibold text-[#16C7B2]">
                    {f.skills.join(' · ')}
                  </p>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between">
                <span className="text-xs font-bold tabular-nums">
                  {f.hourlyRateFcfa > 0 ? `${fmt(f.hourlyRateFcfa)}/h` : `${f.servicesCount} service(s)`}
                </span>
                <button
                  type="button"
                  onClick={() => handleContactSeller(f.userId, `Contact avec ${f.fullName}`)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#16C7B2] px-3 py-1.5 text-xs font-extrabold text-[#101B35] cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Contacter
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Service Detail & Order Modal */}
      {selectedService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344] p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <p className="text-xs font-bold text-[#16C7B2]">{selectedService.category}</p>
                <h2 className="font-display text-xl font-extrabold text-[#101B35] dark:text-white">
                  {selectedService.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedService(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line">
              {selectedService.description}
            </p>
            {selectedService.conditions && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                <strong>Conditions :</strong> {selectedService.conditions}
              </p>
            )}
            <div className="mt-4 flex items-center justify-between border-y border-slate-100 dark:border-white/10 py-3">
              <span className="text-xs font-semibold">
                Vendeur : {selectedService.sellerBusinessName || selectedService.sellerName} · Délai {selectedService.deliveryDays}j
              </span>
              <span className="font-display text-xl font-extrabold tabular-nums text-[#16C7B2]">
                {fmt(selectedService.priceFcfa)}
              </span>
            </div>

            <form onSubmit={handleCreateOrder} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1">Brief / Instructions de commande</label>
                <textarea
                  rows={3}
                  placeholder="Décrivez votre besoin exact..."
                  value={brief}
                  onChange={(e) => setBrief(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Moyen de paiement</label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as typeof provider)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                  >
                    {settings.paymentWaveEnabled && <option value="wave">Wave (FCFA)</option>}
                    {settings.paymentOrangeMoneyEnabled && (
                      <option value="orange_money">Orange Money (FCFA)</option>
                    )}
                    {settings.paymentPaypalEnabled && <option value="paypal">PayPal (EUR / USD)</option>}
                    <option value="wallet">Portefeuille MONEYFLOW</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Code promo (optionnel)</label>
                  <input
                    type="text"
                    placeholder="EX: PROMO10"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm uppercase"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Commission plateforme transparente : {settings.commissionPct}%. Aucun paiement externe n’est simulé.
              </p>
              <div className="flex flex-wrap justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleContactSeller(selectedService.sellerUserId, selectedService.title)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-bold cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Discuter
                </button>
                <button
                  type="submit"
                  disabled={ordering}
                  className="rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] cursor-pointer"
                >
                  {ordering ? 'Traitement...' : 'Confirmer la commande'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
