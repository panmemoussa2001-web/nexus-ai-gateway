import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Heart,
  Plus,
  Receipt,
  Star,
  User,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';
import { MF_ORDER_STATUS_LABELS, formatDateShort } from '../i18n';

interface OrderRow {
  id: string;
  orderRef: string;
  sellerUserId: string;
  sellerName: string;
  title: string;
  amountFcfa: number;
  commissionFcfa: number;
  paymentProvider: string;
  status: string;
  deliveryNote: string;
  deliveryUrl: string;
  hasReview: boolean;
  createdAt: string;
}

export const ClientDashboardPage: React.FC<{ section: string }> = ({ section }) => {
  const { user, profile, navigate, showToast, fmt, lang } = useMoneyFlow();
  const [dashboard, setDashboard] = useState<{
    summary: {
      ordersInProgress: number;
      ordersCompleted: number;
      ordersPending: number;
      totalSpentFcfa: number;
      favoritesCount: number;
      unreadNotifications: number;
    };
    recentOrders: OrderRow[];
    recentNotifications: Array<{ id: string; title: string; body: string; created_at: string }>;
    recommendedServices: Array<{
      id: string;
      title: string;
      category: string;
      priceFcfa: number;
      sellerName: string;
    }>;
  } | null>(null);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [favorites, setFavorites] = useState<
    Array<{ item_type: string; item_id: string; title: string; category: string; price_fcfa: number }>
  >([]);
  const [reviewOrder, setReviewOrder] = useState<OrderRow | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      if (section === 'client-dashboard') {
        const res = await apiRequest<NonNullable<typeof dashboard>>('/api/mf/dashboard/client');
        if (res.ok && res.data) setDashboard(res.data);
      } else if (
        section === 'client-orders' ||
        section === 'client-payments' ||
        section === 'client-invoices'
      ) {
        const res = await apiRequest<{ orders: OrderRow[] }>('/api/mf/orders?side=buyer');
        if (res.ok && res.data?.orders) setOrders(res.data.orders);
      } else if (section === 'client-favorites') {
        const res = await apiRequest<{ favorites: typeof favorites }>('/api/mf/favorites');
        if (res.ok && res.data?.favorites) setFavorites(res.data.favorites);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, user?.id]);

  const handleCompleteOrder = async (orderId: string) => {
    const res = await apiRequest(`/api/mf/orders/${orderId}/complete`, { method: 'POST' });
    if (!res.ok) {
      showToast(res.error || 'Impossible de valider cette commande.', 'error');
      return;
    }
    showToast('Livraison validée. Les fonds nets ont été libérés au vendeur.', 'success');
    loadData();
  };

  const handleCancelOrder = async (orderId: string) => {
    const res = await apiRequest(`/api/mf/orders/${orderId}/cancel`, { method: 'POST' });
    if (!res.ok) {
      showToast(res.error || 'Impossible d’annuler.', 'error');
      return;
    }
    showToast('Commande annulée.', 'info');
    loadData();
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewOrder) return;
    const res = await apiRequest(`/api/mf/orders/${reviewOrder.id}/review`, {
      method: 'POST',
      body: JSON.stringify({ rating, comment }),
    });
    if (!res.ok) {
      showToast(res.error || 'Impossible d’envoyer votre avis.', 'error');
      return;
    }
    showToast('Merci pour votre évaluation !', 'success');
    setReviewOrder(null);
    setComment('');
    loadData();
  };

  const handleRemoveFavorite = async (itemType: string, itemId: string) => {
    await apiRequest('/api/mf/favorites/toggle', {
      method: 'POST',
      body: JSON.stringify({ itemType, itemId }),
    });
    loadData();
  };

  if (section === 'client-profile') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            Mon profil
          </h1>
          <button
            type="button"
            onClick={() => navigate('client-settings')}
            className="rounded-xl bg-[#16C7B2] px-4 py-2 text-xs font-extrabold text-[#101B35] hover:bg-[#13B29F] cursor-pointer"
          >
            Modifier mes informations
          </button>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#101B35] text-[#16C7B2]">
              <User className="h-8 w-8" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-[#101B35] dark:text-white">
                {user?.fullName}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-300">{user?.email}</p>
              <p className="text-xs font-semibold text-[#16C7B2] mt-1">
                Rôles actifs : Client{profile?.isSeller ? ' · Vendeur' : ''}
                {profile?.isCompany ? ' · Entreprise' : ''}
                {user?.role === 'admin' ? ' · Administrateur' : ''}
              </p>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 dark:border-white/10 pt-5 text-sm">
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Pays / Ville</p>
              <p className="mt-0.5 font-semibold text-[#101B35] dark:text-white">
                {[profile?.city, profile?.country].filter(Boolean).join(', ') || 'Non renseigné'}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Téléphone</p>
              <p className="mt-0.5 font-semibold text-[#101B35] dark:text-white">
                {profile?.phone || 'Non renseigné'}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">E-mail vérifié</p>
              <p className="mt-0.5 font-semibold text-[#16C7B2]">
                {user?.emailVerified ? 'Vérifié' : 'En attente de vérification'}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'client-favorites') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
          Mes favoris
        </h1>
        {favorites.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center">
            <Heart className="mx-auto h-10 w-10 text-slate-400 mb-3" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Aucun favori enregistré pour le moment.
            </p>
            <button
              type="button"
              onClick={() => navigate('client-services')}
              className="mt-4 rounded-xl bg-[#16C7B2] px-4 py-2 text-xs font-extrabold text-[#101B35] cursor-pointer"
            >
              Explorer les services
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {favorites.map((fav) => (
              <div
                key={`${fav.item_type}-${fav.item_id}`}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5 flex flex-col justify-between"
              >
                <div>
                  <p className="text-xs font-bold text-[#16C7B2]">{fav.category || fav.item_type}</p>
                  <h3 className="mt-1 font-display text-base font-bold text-[#101B35] dark:text-white">
                    {fav.title || 'Élément'}
                  </h3>
                  {fav.price_fcfa > 0 && (
                    <p className="mt-2 text-sm font-extrabold tabular-nums text-[#D9AD57]">
                      {fmt(fav.price_fcfa)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveFavorite(fav.item_type, fav.item_id)}
                  className="mt-4 text-xs font-bold text-rose-500 hover:underline self-start cursor-pointer"
                >
                  Retirer des favoris
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (
    section === 'client-orders' ||
    section === 'client-payments' ||
    section === 'client-invoices'
  ) {
    const title =
      section === 'client-payments'
        ? 'Mes paiements'
        : section === 'client-invoices'
          ? 'Mes factures'
          : 'Mes commandes';
    const Icon =
      section === 'client-payments'
        ? CreditCard
        : section === 'client-invoices'
          ? Receipt
          : ClipboardList;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            {title}
          </h1>
          <button
            type="button"
            onClick={() => navigate('client-services')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#16C7B2] px-4 py-2 text-xs font-extrabold text-[#101B35] hover:bg-[#13B29F] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Créer une commande
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Chargement...</p>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center">
            <Icon className="mx-auto h-10 w-10 text-slate-400 mb-3" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              Aucune donnée enregistrée pour le moment.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-white/10 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Référence</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Vendeur</th>
                  <th className="px-4 py-3">Paiement</th>
                  <th className="px-4 py-3 text-right">Montant</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {orders.map((o) => {
                  const st = MF_ORDER_STATUS_LABELS[o.status] || {
                    label: o.status,
                    color: 'text-slate-500',
                  };
                  return (
                    <tr key={o.id}>
                      <td className="px-4 py-3 font-mono text-xs font-bold">{o.orderRef}</td>
                      <td className="px-4 py-3 font-semibold text-[#101B35] dark:text-white">
                        {o.title}
                        <p className="text-[11px] font-normal text-slate-400">
                          {formatDateShort(o.createdAt, lang)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">{o.sellerName}</td>
                      <td className="px-4 py-3 text-xs uppercase font-semibold">{o.paymentProvider}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        {fmt(o.amountFcfa)}
                      </td>
                      <td className={`px-4 py-3 text-xs font-bold ${st.color}`}>{st.label}</td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        {o.status === 'delivered' && (
                          <button
                            type="button"
                            onClick={() => handleCompleteOrder(o.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#16C7B2] px-2.5 py-1 text-xs font-bold text-[#101B35] cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Valider
                          </button>
                        )}
                        {o.status === 'pending_payment' && (
                          <button
                            type="button"
                            onClick={() => handleCancelOrder(o.id)}
                            className="text-xs font-bold text-rose-500 hover:underline cursor-pointer"
                          >
                            Annuler
                          </button>
                        )}
                        {o.status === 'completed' && !o.hasReview && (
                          <button
                            type="button"
                            onClick={() => setReviewOrder(o)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D9AD57]/50 px-2.5 py-1 text-xs font-bold text-[#D9AD57] cursor-pointer"
                          >
                            <Star className="h-3.5 w-3.5" />
                            Noter
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {reviewOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form
              onSubmit={handleReviewSubmit}
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344] p-6 space-y-4"
            >
              <h3 className="font-display text-lg font-extrabold text-[#101B35] dark:text-white">
                Évaluer : {reviewOrder.title}
              </h3>
              <div>
                <label className="block text-xs font-bold mb-1">Note (1 à 5)</label>
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} / 5
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={3}
                placeholder="Votre retour sur la prestation..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewOrder(null)}
                  className="rounded-lg border border-slate-300 dark:border-white/15 px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#16C7B2] px-4 py-2 text-xs font-extrabold text-[#101B35] cursor-pointer"
                >
                  Publier l’avis
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Main Client Dashboard Overview
  const firstName = profile?.firstName || user?.fullName?.split(' ')[0] || 'Client';
  const sum = dashboard?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#101B35] dark:text-white">
            Bonjour, {firstName}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
            Voici le résumé réel de votre activité client sur MONEYFLOW GLOBAL.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('client-services')}
          className="inline-flex items-center gap-2 rounded-xl bg-[#16C7B2] px-5 py-2.5 text-sm font-extrabold text-[#101B35] hover:bg-[#13B29F] transition cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Créer une commande
        </button>
      </div>

      {/* Real KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Commandes en cours', value: String(sum?.ordersInProgress ?? 0) },
          { label: 'Commandes terminées', value: String(sum?.ordersCompleted ?? 0) },
          { label: 'En attente de paiement', value: String(sum?.ordersPending ?? 0) },
          { label: 'Dépenses totales', value: fmt(sum?.totalSpentFcfa ?? 0), accent: true },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
          >
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p
              className={`mt-2 font-display text-2xl font-extrabold tabular-nums ${
                kpi.accent ? 'text-[#16C7B2]' : 'text-[#101B35] dark:text-white'
              }`}
            >
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-extrabold text-[#101B35] dark:text-white">
              Activité récente
            </h2>
            <button
              type="button"
              onClick={() => navigate('client-orders')}
              className="text-xs font-bold text-[#16C7B2] hover:underline cursor-pointer"
            >
              Tout voir
            </button>
          </div>
          {!dashboard?.recentOrders?.length ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
              Aucune commande enregistrée pour le moment. Explorez le catalogue pour démarrer.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/5">
              {dashboard.recentOrders.map((o) => (
                <div key={o.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#101B35] dark:text-white">
                      {o.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {o.orderRef} · {o.sellerName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-extrabold tabular-nums">{fmt(o.amountFcfa)}</p>
                    <p className="text-[11px] font-semibold text-[#16C7B2]">
                      {MF_ORDER_STATUS_LABELS[o.status]?.label || o.status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6">
          <h2 className="font-display text-lg font-extrabold text-[#101B35] dark:text-white mb-4">
            Notifications importantes
          </h2>
          {!dashboard?.recentNotifications?.length ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Aucune notification pour le moment.
            </p>
          ) : (
            <div className="space-y-3">
              {dashboard.recentNotifications.map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-slate-100 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#101B35] p-3"
                >
                  <p className="text-xs font-bold text-[#101B35] dark:text-white">{n.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-300">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recommendations from real DB services */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-extrabold text-[#101B35] dark:text-white">
            Services recommandés
          </h2>
          <button
            type="button"
            onClick={() => navigate('client-services')}
            className="text-xs font-bold text-[#16C7B2] hover:underline cursor-pointer"
          >
            Explorer la marketplace
          </button>
        </div>
        {!dashboard?.recommendedServices?.length ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            Aucun service publié pour le moment. Basculez vers l’Espace Vendeur pour publier le premier service.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {dashboard.recommendedServices.map((s) => (
              <div
                key={s.id}
                onClick={() => navigate('client-services')}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-[#F4F6FA] dark:bg-[#101B35] p-4 hover:border-[#16C7B2] transition cursor-pointer"
              >
                <p className="text-[11px] font-bold text-[#16C7B2]">{s.category}</p>
                <h3 className="mt-1 font-display text-sm font-bold text-[#101B35] dark:text-white line-clamp-2">
                  {s.title}
                </h3>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{s.sellerName}</p>
                <p className="mt-2 font-extrabold tabular-nums text-[#D9AD57]">{fmt(s.priceFcfa)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
