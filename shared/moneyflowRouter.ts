import type express from 'express';
import {
  isAiConfigured,
  runMoneyflowAiTask,
  type AiTaskType,
} from '../server/aiAssistantService.ts';
import type { NexusAuthService } from './authCore.ts';
import {
  MF_CATEGORIES,
  MoneyflowService,
  type MfPaymentProvider,
} from './moneyflowService.ts';

const VALID_AI_TASKS: AiTaskType[] = [
  'draft_listing',
  'improve_description',
  'translate',
  'draft_application',
  'seller_advice',
  'find_provider',
  'business_ideas',
];

export interface MountMoneyflowOptions {
  authService: NexusAuthService;
  moneyflowService: MoneyflowService;
  extractSessionToken: (req: express.Request) => string | null;
}

export function mountMoneyflowRoutes(app: express.Express, opts: MountMoneyflowOptions): void {
  const { authService, moneyflowService, extractSessionToken } = opts;

  const requireAuth = async (
    req: express.Request,
    res: express.Response
  ): Promise<{ id: string; email: string; fullName: string; role: 'client' | 'admin' } | null> => {
    const token = extractSessionToken(req);
    const session = await authService.getAuthenticatedSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentification requise.', code: 'UNAUTHORIZED' });
      return null;
    }
    return {
      id: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      role: session.user.role === 'admin' ? 'admin' : 'client',
    };
  };

  const requireAdmin = async (
    req: express.Request,
    res: express.Response
  ): Promise<{ id: string; email: string; fullName: string; role: 'admin' } | null> => {
    const user = await requireAuth(req, res);
    if (!user) return null;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Accès administrateur requis.', code: 'FORBIDDEN' });
      return null;
    }
    return { ...user, role: 'admin' };
  };

  // ==================== PUBLIC CONFIG & DISCOVERY ====================

  app.get('/api/mf/public/config', async (_req, res) => {
    const settings = await moneyflowService.getPlatformSettings();
    res.json({
      settings,
      categories: MF_CATEGORIES,
      aiConfigured: isAiConfigured(),
    });
  });

  app.get('/api/mf/services', async (req, res) => {
    const token = extractSessionToken(req);
    const session = token ? await authService.getAuthenticatedSession(token) : null;
    const services = await moneyflowService.listServices({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
      maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : undefined,
      viewerUserId: session?.user.id,
    });
    res.json({ services, categories: MF_CATEGORIES });
  });

  app.get('/api/mf/freelancers', async (req, res) => {
    const freelancers = await moneyflowService.listFreelancers({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
    });
    res.json({ freelancers });
  });

  app.get('/api/mf/missions', async (req, res) => {
    const missions = await moneyflowService.listMissions({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : 'open',
    });
    res.json({ missions });
  });

  app.get('/api/mf/products', async (req, res) => {
    const products = await moneyflowService.listProducts({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      productType: typeof req.query.type === 'string' ? req.query.type : undefined,
    });
    res.json({ products });
  });

  app.post('/api/mf/public/contact', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.submitContactMessage({
      fullName: String(body.fullName ?? ''),
      email: String(body.email ?? ''),
      subject: String(body.subject ?? 'Contact'),
      message: String(body.message ?? ''),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  // ==================== PROFILE & DASHBOARDS ====================

  app.get('/api/mf/profile', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const profile = await moneyflowService.ensureProfile(user.id);
    res.json({ profile });
  });

  app.patch('/api/mf/profile', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.updateProfile(
      user.id,
      (req.body ?? {}) as Record<string, unknown>
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  app.get('/api/mf/dashboard/client', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const dashboard = await moneyflowService.getClientDashboard(user.id);
    res.json(dashboard);
  });

  app.get('/api/mf/dashboard/seller', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const dashboard = await moneyflowService.getSellerDashboard(user.id);
    res.json(dashboard);
  });

  // ==================== SERVICES & FAVORITES ====================

  app.get('/api/mf/seller/services', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const services = await moneyflowService.listServices({ sellerUserId: user.id, limit: 100 });
    res.json({ services });
  });

  app.post('/api/mf/services', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.createService(
      user.id,
      (req.body ?? {}) as Record<string, unknown>
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  app.patch('/api/mf/services/:serviceId', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.updateService(
      user.id,
      user.role,
      req.params.serviceId,
      (req.body ?? {}) as Record<string, unknown>
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  app.get('/api/mf/favorites', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const favorites = await moneyflowService.listFavorites(user.id);
    res.json({ favorites });
  });

  app.post('/api/mf/favorites/toggle', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const itemType = String(body.itemType ?? 'service');
    if (!['service', 'product', 'freelancer'].includes(itemType)) {
      res.status(400).json({ error: 'Type de favori invalide.' });
      return;
    }
    const result = await moneyflowService.toggleFavorite(
      user.id,
      itemType as 'service' | 'product' | 'freelancer',
      String(body.itemId ?? '')
    );
    res.json(result);
  });

  // ==================== ORDERS & REVIEWS ====================

  app.get('/api/mf/orders', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const sideRaw = String(req.query.side ?? 'all');
    const side = sideRaw === 'buyer' || sideRaw === 'seller' ? sideRaw : 'all';
    const orders = await moneyflowService.listOrdersForUser(user.id, side);
    res.json({ orders });
  });

  app.post('/api/mf/orders', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const providerRaw = String(body.paymentProvider ?? 'wave');
    const paymentProvider: MfPaymentProvider = ['paypal', 'wave', 'orange_money', 'wallet'].includes(
      providerRaw
    )
      ? (providerRaw as MfPaymentProvider)
      : 'wave';
    const result = await moneyflowService.createOrder(user.id, {
      serviceId: String(body.serviceId ?? ''),
      brief: typeof body.brief === 'string' ? body.brief : '',
      paymentProvider,
      promoCode: typeof body.promoCode === 'string' ? body.promoCode : '',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.status(201).json(result.data);
  });

  app.post('/api/mf/orders/:orderId/deliver', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.deliverOrder(
      user.id,
      req.params.orderId,
      String(body.deliveryNote ?? ''),
      typeof body.deliveryUrl === 'string' ? body.deliveryUrl : ''
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  app.post('/api/mf/orders/:orderId/complete', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.completeOrder(user.id, user.role, req.params.orderId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  app.post('/api/mf/orders/:orderId/cancel', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.cancelOrder(user.id, user.role, req.params.orderId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  app.post('/api/mf/orders/:orderId/review', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.createReview(
      user.id,
      req.params.orderId,
      Number(body.rating ?? 5),
      String(body.comment ?? '')
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  app.get('/api/mf/seller/reviews', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const reviews = await moneyflowService.listReviewsForUser(user.id);
    res.json({ reviews });
  });

  app.get('/api/mf/seller/clients', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const clients = await moneyflowService.listSellerClients(user.id);
    res.json({ clients });
  });

  // ==================== MISSIONS & APPLICATIONS ====================

  app.get('/api/mf/missions/mine', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const missions = await moneyflowService.listMissions({ companyUserId: user.id });
    res.json({ missions });
  });

  app.post('/api/mf/missions', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.createMission(
      user.id,
      (req.body ?? {}) as Record<string, unknown>
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  app.post('/api/mf/missions/:missionId/apply', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.applyToMission(user.id, req.params.missionId, {
      coverLetter: String(body.coverLetter ?? ''),
      proposedPriceFcfa: Number(body.proposedPriceFcfa ?? 0),
      estimatedDays: Number(body.estimatedDays ?? 7),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  app.get('/api/mf/missions/:missionId/applications', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const applications = await moneyflowService.listMissionApplications(
      user.id,
      'mission',
      req.params.missionId
    );
    res.json({ applications });
  });

  app.get('/api/mf/applications/mine', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const applications = await moneyflowService.listMissionApplications(user.id, 'freelancer');
    res.json({ applications });
  });

  app.post('/api/mf/applications/:applicationId/accept', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const providerRaw = String(body.paymentProvider ?? 'wave');
    const paymentProvider: MfPaymentProvider = ['paypal', 'wave', 'orange_money', 'wallet'].includes(
      providerRaw
    )
      ? (providerRaw as MfPaymentProvider)
      : 'wave';
    const result = await moneyflowService.acceptMissionApplication(
      user.id,
      req.params.applicationId,
      paymentProvider
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  // ==================== DIGITAL SHOP ====================

  app.get('/api/mf/seller/products', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const products = await moneyflowService.listProducts({ sellerUserId: user.id });
    res.json({ products });
  });

  app.post('/api/mf/products', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.createProduct(
      user.id,
      (req.body ?? {}) as Record<string, unknown>
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  app.get('/api/mf/cart', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const items = await moneyflowService.getCart(user.id);
    res.json({ items });
  });

  app.post('/api/mf/cart', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.addToCart(user.id, String(body.productId ?? ''));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  app.delete('/api/mf/cart/:productId', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    await moneyflowService.removeFromCart(user.id, req.params.productId);
    res.json({ ok: true });
  });

  app.post('/api/mf/cart/checkout-wallet', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.checkoutCartWithWallet(user.id);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, code: result.code });
      return;
    }
    res.json(result.data);
  });

  app.get('/api/mf/purchases', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const purchases = await moneyflowService.listMyPurchases(user.id);
    res.json({ purchases });
  });

  app.get('/api/mf/purchases/:purchaseId/download', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.downloadPurchaseFile(user.id, req.params.purchaseId);
    if (!result.ok || !result.data) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  // ==================== WALLET & WITHDRAWALS ====================

  app.get('/api/mf/wallet', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const data = await moneyflowService.getWalletWithLedger(user.id);
    res.json(data);
  });

  app.post('/api/mf/withdrawals', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const methodRaw = String(body.method ?? 'wave');
    if (!['paypal', 'wave', 'orange_money'].includes(methodRaw)) {
      res.status(400).json({ error: 'Méthode de retrait invalide (PayPal, Wave ou Orange Money).' });
      return;
    }
    const result = await moneyflowService.requestWithdrawal(
      user.id,
      methodRaw as 'paypal' | 'wave' | 'orange_money',
      Number(body.amountFcfa ?? 0),
      String(body.destination ?? '')
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  // ==================== MESSAGING & REPORTS ====================

  app.get('/api/mf/conversations', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const conversations = await moneyflowService.listConversations(user.id);
    res.json({ conversations });
  });

  app.post('/api/mf/conversations', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.getOrCreateConversation(
      user.id,
      String(body.peerUserId ?? ''),
      typeof body.subject === 'string' ? body.subject : '',
      typeof body.orderId === 'string' ? body.orderId : undefined,
      typeof body.missionId === 'string' ? body.missionId : undefined
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json(result.data);
  });

  app.get('/api/mf/conversations/:conversationId/messages', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.listMessages(user.id, req.params.conversationId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  app.post('/api/mf/conversations/:conversationId/messages', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.sendMessage(
      user.id,
      req.params.conversationId,
      String(body.body ?? ''),
      typeof body.attachmentName === 'string' ? body.attachmentName : '',
      typeof body.attachmentUrl === 'string' ? body.attachmentUrl : ''
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  app.post('/api/mf/conversations/:conversationId/block', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const result = await moneyflowService.blockConversation(user.id, req.params.conversationId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  app.post('/api/mf/reports', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.createReport(
      user.id,
      String(body.targetType ?? 'message'),
      String(body.targetId ?? ''),
      String(body.reason ?? '')
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  // ==================== NOTIFICATIONS, CLAIMS, PROMOS, PRIVACY ====================

  app.get('/api/mf/notifications', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const notifications = await moneyflowService.listNotifications(user.id, 60);
    res.json({ notifications });
  });

  app.post('/api/mf/notifications/:notificationId/read', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    await moneyflowService.markNotificationRead(user.id, req.params.notificationId);
    res.json({ ok: true });
  });

  app.post('/api/mf/notifications/read-all', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    await moneyflowService.markAllNotificationsRead(user.id);
    res.json({ ok: true });
  });

  app.delete('/api/mf/notifications/:notificationId', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    await moneyflowService.deleteNotification(user.id, req.params.notificationId);
    res.json({ ok: true });
  });

  app.get('/api/mf/claims', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const claims = await moneyflowService.listMyClaims(user.id);
    res.json({ claims });
  });

  app.post('/api/mf/claims', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.createClaim(user.id, {
      orderId: typeof body.orderId === 'string' && body.orderId ? body.orderId : undefined,
      category: typeof body.category === 'string' ? body.category : 'order',
      subject: String(body.subject ?? ''),
      description: String(body.description ?? ''),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  app.get('/api/mf/seller/promotions', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const promotions = await moneyflowService.listPromotions(user.id);
    res.json({ promotions });
  });

  app.post('/api/mf/seller/promotions', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = await moneyflowService.createPromotion(user.id, {
      code: String(body.code ?? ''),
      discountPct: Number(body.discountPct ?? 10),
      maxUses: body.maxUses ? Number(body.maxUses) : 50,
      serviceId: typeof body.serviceId === 'string' ? body.serviceId : undefined,
      expiresAt: typeof body.expiresAt === 'string' ? body.expiresAt : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result.data);
  });

  app.post('/api/mf/seller/promotions/:promoId/toggle', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    await moneyflowService.togglePromotion(user.id, req.params.promoId);
    res.json({ ok: true });
  });

  app.get('/api/mf/privacy/export', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const snapshot = await moneyflowService.exportUserData(user.id);
    res.json(snapshot);
  });

  app.post('/api/mf/privacy/request-deletion', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    await moneyflowService.requestAccountDeletion(user.id);
    res.json({ ok: true });
  });

  // ==================== AI ASSISTANT (GEMINI) ====================

  app.get('/api/mf/ai/status', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const quota = await moneyflowService.getAiQuotaStatus(user.id);
    res.json({
      configured: isAiConfigured(),
      ...quota,
    });
  });

  app.post('/api/mf/ai/assist', async (req, res) => {
    const user = await requireAuth(req, res);
    if (!user) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const taskTypeRaw = String(body.taskType ?? 'draft_listing');
    if (!VALID_AI_TASKS.includes(taskTypeRaw as AiTaskType)) {
      res.status(400).json({ error: 'Type de tâche IA invalide.' });
      return;
    }
    const quota = await moneyflowService.getAiQuotaStatus(user.id);
    if (!quota.enabled) {
      res.status(403).json({
        error: 'L’assistant IA est actuellement désactivé par l’administrateur.',
        code: 'AI_DISABLED',
      });
      return;
    }
    if (quota.dailyUsed >= quota.dailyQuota || quota.monthlyUsed >= quota.monthlyQuota) {
      res.status(429).json({
        error: 'Quota quotidien ou mensuel de l’assistant IA atteint.',
        code: 'AI_QUOTA_EXCEEDED',
      });
      return;
    }

    const aiRes = await runMoneyflowAiTask({
      taskType: taskTypeRaw as AiTaskType,
      prompt: String(body.prompt ?? ''),
      targetLanguage: typeof body.targetLanguage === 'string' ? body.targetLanguage : undefined,
      uiLanguage: typeof body.uiLanguage === 'string' ? body.uiLanguage : 'fr',
    });
    if (!aiRes.ok || !aiRes.text) {
      res.status(aiRes.status).json({ error: aiRes.error, code: aiRes.code });
      return;
    }
    await moneyflowService.recordAiUsage({
      userId: user.id,
      taskType: taskTypeRaw,
      model: aiRes.model || 'gemini-helium',
      inputChars: aiRes.inputChars || 0,
      outputChars: aiRes.outputChars || 0,
    });
    const nextQuota = await moneyflowService.getAiQuotaStatus(user.id);
    res.json({
      text: aiRes.text,
      model: aiRes.model,
      quota: nextQuota,
    });
  });

  // ==================== ADMIN CONSOLE ====================

  app.get('/api/mf/admin/overview', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const overview = await moneyflowService.getAdminOverview();
    res.json({ ...overview, aiConfigured: isAiConfigured() });
  });

  app.get('/api/mf/admin/settings', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const settings = await moneyflowService.getPlatformSettings();
    res.json({ settings });
  });

  app.patch('/api/mf/admin/settings', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const settings = await moneyflowService.updatePlatformSettings(
      admin.id,
      admin.email,
      (req.body ?? {}) as Record<string, unknown>
    );
    res.json({ settings });
  });

  app.get('/api/mf/admin/entities/:entity', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const rows = await moneyflowService.adminListTable(req.params.entity);
    res.json({ entity: req.params.entity, rows });
  });

  app.post('/api/mf/admin/withdrawals/:withdrawalId/process', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const statusRaw = String(body.status ?? '');
    if (!['reviewing', 'approved', 'paid', 'rejected'].includes(statusRaw)) {
      res.status(400).json({ error: 'Statut de retrait invalide.' });
      return;
    }
    const result = await moneyflowService.adminProcessWithdrawal(
      admin.id,
      admin.email,
      req.params.withdrawalId,
      statusRaw as 'reviewing' | 'approved' | 'paid' | 'rejected',
      typeof body.adminNote === 'string' ? body.adminNote : ''
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  app.patch('/api/mf/admin/claims/:claimId', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const statusRaw = String(body.status ?? 'reviewing');
    if (!['open', 'reviewing', 'resolved', 'rejected'].includes(statusRaw)) {
      res.status(400).json({ error: 'Statut invalide.' });
      return;
    }
    await moneyflowService.adminUpdateClaim(
      admin.id,
      req.params.claimId,
      statusRaw as 'open' | 'reviewing' | 'resolved' | 'rejected',
      String(body.resolutionNote ?? '')
    );
    res.json({ ok: true });
  });

  app.patch('/api/mf/admin/reports/:reportId', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const statusRaw = String(body.status ?? 'reviewed');
    if (!['open', 'reviewed', 'actioned', 'dismissed'].includes(statusRaw)) {
      res.status(400).json({ error: 'Statut invalide.' });
      return;
    }
    await moneyflowService.adminUpdateReport(
      admin.id,
      req.params.reportId,
      statusRaw as 'open' | 'reviewed' | 'actioned' | 'dismissed',
      String(body.adminNote ?? '')
    );
    res.json({ ok: true });
  });

  app.post('/api/mf/admin/notifications/broadcast', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = String(body.title ?? '').trim();
    const message = String(body.body ?? '').trim();
    if (title.length < 3 || message.length < 5) {
      res.status(400).json({ error: 'Titre et message requis.' });
      return;
    }
    const result = await moneyflowService.adminBroadcastNotification(
      admin.id,
      title,
      message,
      body.category === 'security' ? 'security' : 'account'
    );
    res.json(result);
  });

  app.get('/api/mf/admin/backup', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const backup = await moneyflowService.adminGenerateBackupSnapshot(admin.id);
    res.json(backup);
  });
}
