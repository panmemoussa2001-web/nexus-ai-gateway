import React, { useEffect, useState } from 'react';
import { Plus, Sparkles, Star, Tag, Truck } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useMoneyFlow } from '../context/MoneyFlowContext';
import { MF_CATEGORIES_LIST, MF_ORDER_STATUS_LABELS } from '../i18n';

export const SellerDashboardPage: React.FC<{ section: string }> = ({ section }) => {
  const { user, navigate, showToast, fmt } = useMoneyFlow();
  const [dashboard, setDashboard] = useState<{
    summary: {
      totalRevenueFcfa: number;
      availableBalanceFcfa: number;
      pendingRevenueFcfa: number;
      activeOrders: number;
      completedOrders: number;
      publishedServices: number;
      clientsCount: number;
      avgRating: number;
      reviewsCount: number;
      applicationsCount: number;
    };
  } | null>(null);
  const [services, setServices] = useState<Array<{ id: string; title: string; category: string; priceFcfa: number; deliveryDays: number; status: string }>>([]);
  const [orders, setOrders] = useState<Array<{ id: string; orderRef: string; title: string; buyerName: string; amountFcfa: number; sellerNetFcfa: number; status: string }>>([]);
  const [clients, setClients] = useState<Array<{ user_id: string; full_name: string; email: string; orders_count: number; total_spent_fcfa: number }>>([]);
  const [reviews, setReviews] = useState<Array<{ id: string; reviewer_name: string; order_title: string; rating: number; comment: string }>>([]);
  const [promos, setPromos] = useState<Array<{ id: string; code: string; discount_pct: number; used_count: number; max_uses: number; is_active: number }>>([]);

  const [newService, setNewService] = useState({
    title: '',
    description: '',
    category: MF_CATEGORIES_LIST[0] as string,
    priceFcfa: 25000,
    deliveryDays: 3,
    conditions: '',
    imageUrl: '',
  });
  const [deliverOrderId, setDeliverOrderId] = useState<string | null>(null);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [deliveryUrl, setDeliveryUrl] = useState('');
  const [promoForm, setPromoForm] = useState({ code: '', discountPct: 10, maxUses: 50 });

  const loadData = async () => {
    if (!user) return;
    if (section === 'seller-dashboard' || section === 'seller-revenue' || section === 'seller-stats') {
      const res = await apiRequest<NonNullable<typeof dashboard>>('/api/mf/dashboard/seller');
      if (res.ok && res.data) setDashboard(res.data);
    }
    if (section === 'seller-services') {
      const res = await apiRequest<{ services: typeof services }>('/api/mf/seller/services');
      if (res.ok && res.data?.services) setServices(res.data.services);
    }
    if (section === 'seller-orders') {
      const res = await apiRequest<{ orders: typeof orders }>('/api/mf/orders?side=seller');
      if (res.ok && res.data?.orders) setOrders(res.data.orders);
    }
    if (section === 'seller-clients') {
      const res = await apiRequest<{ clients: typeof clients }>('/api/mf/seller/clients');
      if (res.ok && res.data?.clients) setClients(res.data.clients);
    }
    if (section === 'seller-reviews') {
      const res = await apiRequest<{ reviews: typeof reviews }>('/api/mf/seller/reviews');
      if (res.ok && res.data?.reviews) setReviews(res.data.reviews);
    }
    if (section === 'seller-promotions') {
      const res = await apiRequest<{ promotions: typeof promos }>('/api/mf/seller/promotions');
      if (res.ok && res.data?.promotions) setPromos(res.data.promotions);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, user?.id]);

  const handlePublishService = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/mf/services', {
      method: 'POST',
      body: JSON.stringify(newService),
    });
    if (!res.ok) {
      showToast(res.error || 'Échec de publication du service.', 'error');
      return;
    }
    showToast('Service publié avec succès !', 'success');
    setNewService({
      title: '',
      description: '',
      category: MF_CATEGORIES_LIST[0],
      priceFcfa: 25000,
      deliveryDays: 3,
      conditions: '',
      imageUrl: '',
    });
    navigate('seller-services');
  };

  const handleDeliver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverOrderId) return;
    const res = await apiRequest(`/api/mf/orders/${deliverOrderId}/deliver`, {
      method: 'POST',
      body: JSON.stringify({ deliveryNote, deliveryUrl }),
    });
    if (!res.ok) {
      showToast(res.error || 'Impossible de livrer.', 'error');
      return;
    }
    showToast('Commande livrée. En attente de validation client.', 'success');
    setDeliverOrderId(null);
    setDeliveryNote('');
    setDeliveryUrl('');
    loadData();
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest('/api/mf/seller/promotions', {
      method: 'POST',
      body: JSON.stringify(promoForm),
    });
    if (!res.ok) {
      showToast(res.error || 'Impossible de créer le code promo.', 'error');
      return;
    }
    showToast('Code promotionnel créé.', 'success');
    setPromoForm({ code: '', discountPct: 10, maxUses: 50 });
    loadData();
  };

  if (section === 'seller-add-service') {
    return (
      <div className="max-w-2xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            Ajouter un service
          </h1>
          <button
            type="button"
            onClick={() => navigate('ai-assistant')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D9AD57] hover:underline cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            Rédiger avec l’IA
          </button>
        </div>
        <form
          onSubmit={handlePublishService}
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-6 space-y-4"
        >
          <div>
            <label className="block text-xs font-bold mb-1">Titre du service</label>
            <input
              required
              placeholder="Ex: Création de site vitrine professionnel"
              value={newService.title}
              onChange={(e) => setNewService((s) => ({ ...s, title: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold mb-1">Catégorie</label>
              <select
                value={newService.category}
                onChange={(e) => setNewService((s) => ({ ...s, category: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              >
                {MF_CATEGORIES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Prix (FCFA)</label>
              <input
                required
                type="number"
                min={500}
                value={newService.priceFcfa}
                onChange={(e) => setNewService((s) => ({ ...s, priceFcfa: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Délai (jours)</label>
              <input
                required
                type="number"
                min={1}
                value={newService.deliveryDays}
                onChange={(e) =>
                  setNewService((s) => ({ ...s, deliveryDays: Number(e.target.value) }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Description détaillée</label>
            <textarea
              required
              rows={5}
              value={newService.description}
              onChange={(e) => setNewService((s) => ({ ...s, description: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Conditions (optionnel)</label>
            <input
              value={newService.conditions}
              onChange={(e) => setNewService((s) => ({ ...s, conditions: e.target.value }))}
              placeholder="Ex: 2 révisions incluses"
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">URL image (optionnel)</label>
            <input
              type="url"
              placeholder="https://..."
              value={newService.imageUrl}
              onChange={(e) => setNewService((s) => ({ ...s, imageUrl: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#16C7B2] px-6 py-3 text-sm font-extrabold text-[#101B35] cursor-pointer"
          >
            Publier le service
          </button>
        </form>
      </div>
    );
  }

  if (section === 'seller-services') {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
            Mes services
          </h1>
          <button
            type="button"
            onClick={() => navigate('seller-add-service')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#16C7B2] px-4 py-2 text-xs font-extrabold text-[#101B35] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Ajouter un service
          </button>
        </div>
        {services.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center">
            <p className="text-sm font-semibold text-slate-500">Aucun service publié.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {services.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
              >
                <p className="text-xs font-bold text-[#16C7B2]">{s.category}</p>
                <h3 className="mt-1 font-display font-bold">{s.title}</h3>
                <p className="mt-2 font-extrabold tabular-nums text-[#D9AD57]">{fmt(s.priceFcfa)}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Délai : {s.deliveryDays}j · Statut : {s.status}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (section === 'seller-orders') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-extrabold text-[#101B35] dark:text-white">
          Commandes vendeur
        </h1>
        {orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center text-sm text-slate-500">
            Aucune commande reçue pour le moment.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-white/10 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Réf</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3 text-right">Net vendeur</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-mono text-xs font-bold">{o.orderRef}</td>
                    <td className="px-4 py-3 font-semibold">{o.title}</td>
                    <td className="px-4 py-3 text-xs">{o.buyerName}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-[#16C7B2]">
                      {fmt(o.sellerNetFcfa)}
                    </td>
                    <td className="px-4 py-3 text-xs font-bold">
                      {MF_ORDER_STATUS_LABELS[o.status]?.label || o.status}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {o.status === 'in_progress' && (
                        <button
                          type="button"
                          onClick={() => setDeliverOrderId(o.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#16C7B2] px-3 py-1 text-xs font-extrabold text-[#101B35] cursor-pointer"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          Livrer
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {deliverOrderId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form
              onSubmit={handleDeliver}
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#162344] p-6 space-y-4"
            >
              <h3 className="font-display text-lg font-extrabold">Livrer la commande</h3>
              <textarea
                required
                rows={4}
                placeholder="Note de livraison, résumé des travaux effectués..."
                value={deliveryNote}
                onChange={(e) => setDeliveryNote(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
              <input
                type="url"
                placeholder="Lien vers les livrables (optionnel)"
                value={deliveryUrl}
                onChange={(e) => setDeliveryUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeliverOrderId(null)}
                  className="rounded-lg border border-slate-300 dark:border-white/15 px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#16C7B2] px-4 py-2 text-xs font-extrabold text-[#101B35] cursor-pointer"
                >
                  Confirmer la livraison
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (section === 'seller-clients') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-extrabold">Mes clients</h1>
        {clients.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center text-sm text-slate-500">
            Aucun client enregistré pour le moment.
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] divide-y divide-slate-100 dark:divide-white/5">
            {clients.map((c) => (
              <div key={c.user_id} className="p-4 flex items-center justify-between">
                <div>
                  <p className="font-bold text-sm">{c.full_name}</p>
                  <p className="text-xs text-slate-500">{c.email}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold tabular-nums text-[#16C7B2]">{fmt(c.total_spent_fcfa)}</p>
                  <p className="text-xs text-slate-400">{c.orders_count} commande(s)</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (section === 'seller-reviews') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-extrabold">Évaluations reçues</h1>
        {reviews.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#162344] p-12 text-center text-sm text-slate-500">
            Aucune évaluation reçue pour le moment.
          </div>
        ) : (
          <div className="space-y-3">
            {reviews.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
              >
                <div className="flex items-center justify-between">
                  <p className="font-bold text-sm">{r.reviewer_name}</p>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#D9AD57]">
                    <Star className="h-3.5 w-3.5 fill-[#D9AD57]" /> {r.rating}/5
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{r.order_title}</p>
                <p className="text-sm mt-2">{r.comment}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (section === 'seller-promotions') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-extrabold">Codes promotionnels</h1>
        <form
          onSubmit={handleCreatePromo}
          className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
        >
          <input
            required
            placeholder="EX: WELCOME15"
            value={promoForm.code}
            onChange={(e) => setPromoForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
            className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm uppercase"
          />
          <input
            required
            type="number"
            min={1}
            max={90}
            placeholder="% remise"
            value={promoForm.discountPct}
            onChange={(e) => setPromoForm((p) => ({ ...p, discountPct: Number(e.target.value) }))}
            className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
          />
          <input
            required
            type="number"
            min={1}
            placeholder="Max utilisations"
            value={promoForm.maxUses}
            onChange={(e) => setPromoForm((p) => ({ ...p, maxUses: Number(e.target.value) }))}
            className="rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#101B35] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16C7B2] py-2 text-sm font-extrabold text-[#101B35] cursor-pointer"
          >
            <Tag className="h-4 w-4" />
            Créer
          </button>
        </form>
        {promos.length === 0 ? (
          <p className="text-sm text-slate-500">Aucun code promo créé.</p>
        ) : (
          <div className="space-y-2">
            {promos.map((pr) => (
              <div
                key={pr.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] px-5 py-3"
              >
                <div>
                  <span className="font-mono font-bold text-[#16C7B2]">{pr.code}</span>
                  <span className="ml-3 text-xs font-semibold">-{pr.discount_pct}%</span>
                  <span className="ml-3 text-xs text-slate-400">
                    {pr.used_count} / {pr.max_uses} utilisé(s)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/mf/seller/promotions/${pr.id}/toggle`, {
                      method: 'POST',
                    });
                    loadData();
                  }}
                  className="text-xs font-bold text-[#D9AD57] hover:underline cursor-pointer"
                >
                  {pr.is_active ? 'Actif (désactiver)' : 'Inactif (activer)'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Overview / Revenue / Stats
  const s = dashboard?.summary;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#101B35] dark:text-white">
            {section === 'seller-revenue'
              ? 'Revenus vendeur'
              : section === 'seller-stats'
                ? 'Statistiques vendeur'
                : 'Vue générale vendeur'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-300">
            Indicateurs réels calculés à partir de la base de données.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('seller-add-service')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#16C7B2] px-4 py-2.5 text-xs font-extrabold text-[#101B35] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Ajouter un service
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Solde disponible', value: fmt(s?.availableBalanceFcfa ?? 0), accent: true },
          { label: 'Revenus en attente', value: fmt(s?.pendingRevenueFcfa ?? 0) },
          { label: 'Revenus validés (total)', value: fmt(s?.totalRevenueFcfa ?? 0) },
          { label: 'Services publiés', value: String(s?.publishedServices ?? 0) },
          { label: 'Commandes actives', value: String(s?.activeOrders ?? 0) },
          { label: 'Commandes terminées', value: String(s?.completedOrders ?? 0) },
          { label: 'Nombre de clients', value: String(s?.clientsCount ?? 0) },
          {
            label: 'Évaluation moyenne',
            value: s?.reviewsCount ? `${s.avgRating}/5 (${s.reviewsCount})` : 'Aucune note',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#162344] p-5"
          >
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">{card.label}</p>
            <p
              className={`mt-2 font-display text-xl font-extrabold tabular-nums ${
                card.accent ? 'text-[#16C7B2]' : 'text-[#101B35] dark:text-white'
              }`}
            >
              {card.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
};
