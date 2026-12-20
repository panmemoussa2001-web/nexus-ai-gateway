import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runMoneyflowAiTask } from './aiAssistantService.ts';
import { NodeSqliteAdapter } from './sqliteStore.ts';
import { MoneyflowService } from '../shared/moneyflowService.ts';

function createTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moneyflow-test-'));
  const dbPath = path.join(dir, 'test.db');
  const adapter = new NodeSqliteAdapter(dbPath);
  return {
    adapter,
    mf: new MoneyflowService(adapter),
    cleanup: () => {
      adapter.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function insertUser(adapter: NodeSqliteAdapter, id: string, email: string, name: string, role = 'client') {
  const now = new Date().toISOString();
  await adapter.run(
    `INSERT INTO users (id, full_name, email, organization, password_hash, role, status, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, '', 'hashed', ?, 'active', 1, ?, ?)`,
    [id, name, email, role, now, now]
  );
}

test('zero demo business data on fresh MONEYFLOW GLOBAL schema', async () => {
  const { mf, cleanup } = createTempDb();
  try {
    const overview = (await mf.getAdminOverview()) as { stats: Record<string, number> };
    assert.equal(overview.stats.usersTotal, 0);
    assert.equal(overview.stats.servicesTotal, 0);
    assert.equal(overview.stats.missionsTotal, 0);
    assert.equal(overview.stats.digitalProductsTotal, 0);
    assert.equal(overview.stats.ordersTotal, 0);
    assert.equal(overview.stats.ordersVolumeFcfa, 0);
    assert.equal(overview.stats.commissionsEarnedFcfa, 0);
    const settings = await mf.getPlatformSettings();
    assert.equal(settings.platformName, 'MONEYFLOW GLOBAL');
    assert.equal(settings.creatorName, 'Adama Watt');
  } finally {
    cleanup();
  }
});

test('dual-role marketplace, order escrow ledger, commission math, review & ownership checks', async () => {
  const { adapter, mf, cleanup } = createTempDb();
  try {
    await insertUser(adapter, 'u_seller', 'seller@test.com', 'Awa Diop');
    await insertUser(adapter, 'u_buyer', 'buyer@test.com', 'Moussa Kane');
    await insertUser(adapter, 'u_other', 'other@test.com', 'Autre Utilisateur');

    // Dual role profile check
    const sellerProfile = await mf.ensureProfile('u_seller');
    assert.equal(sellerProfile?.isClient, true);
    assert.equal(sellerProfile?.isSeller, true);

    // Publish service
    const svcRes = await mf.createService('u_seller', {
      title: 'Identité visuelle & charte graphique',
      description: 'Création complète de logo, palette et typographie pour marque internationale.',
      category: 'Graphisme',
      priceFcfa: 50000,
      deliveryDays: 5,
    });
    assert.equal(svcRes.ok, true);
    const serviceId = svcRes.data!.service.id;

    // Cross-user service update blocked
    const forbiddenEdit = await mf.updateService('u_buyer', 'client', serviceId, { priceFcfa: 1000 });
    assert.equal(forbiddenEdit.ok, false);
    assert.equal(forbiddenEdit.status, 403);

    // Seller cannot buy own service
    const selfOrder = await mf.createOrder('u_seller', { serviceId, paymentProvider: 'wave' });
    assert.equal(selfOrder.ok, false);

    // Wallet overdraft blocked when balance is 0
    const overdraftOrder = await mf.createOrder('u_buyer', { serviceId, paymentProvider: 'wallet' });
    assert.equal(overdraftOrder.ok, false);
    assert.equal(overdraftOrder.code, 'INSUFFICIENT_WALLET_BALANCE');

    // Fund buyer wallet explicitly for ledger test
    await mf.ensureWallet('u_buyer');
    await adapter.run(
      'UPDATE mf_wallet_accounts SET available_fcfa = 60000 WHERE user_id = ?',
      ['u_buyer']
    );

    // Create seller promo code (10% off => 45000 FCFA, commission 10% = 4500, seller net = 40500)
    const promo = await mf.createPromotion('u_seller', { code: 'LAUNCH10', discountPct: 10 });
    assert.equal(promo.ok, true);

    const orderRes = await mf.createOrder('u_buyer', {
      serviceId,
      paymentProvider: 'wallet',
      promoCode: 'LAUNCH10',
      brief: 'Besoin d’un logo sobre et moderne',
    });
    assert.equal(orderRes.ok, true);
    const order = orderRes.data!.order;
    assert.equal(order.amountFcfa, 45000);
    assert.equal(order.commissionFcfa, 4500);
    assert.equal(order.sellerNetFcfa, 40500);
    assert.equal(order.status, 'in_progress');

    // Buyer wallet decreased to 15000, seller pending increased to 40500
    assert.equal((await mf.ensureWallet('u_buyer')).availableFcfa, 15000);
    assert.equal((await mf.ensureWallet('u_seller')).pendingFcfa, 40500);

    // Non-seller cannot deliver
    const badDeliver = await mf.deliverOrder('u_other', order.id, 'Fake delivery');
    assert.equal(badDeliver.ok, false);
    assert.equal(badDeliver.status, 403);

    // Seller delivers
    const delivered = await mf.deliverOrder('u_seller', order.id, 'Voici les fichiers finaux');
    assert.equal(delivered.ok, true);

    // Buyer validates delivery => funds released to seller available wallet
    const completed = await mf.completeOrder('u_buyer', 'client', order.id);
    assert.equal(completed.ok, true);
    const sellerWallet = await mf.ensureWallet('u_seller');
    assert.equal(sellerWallet.pendingFcfa, 0);
    assert.equal(sellerWallet.availableFcfa, 40500);
    assert.equal(sellerWallet.totalCommissionFcfa, 4500);

    // Duplicate complete rejected
    const dupComplete = await mf.completeOrder('u_buyer', 'client', order.id);
    assert.equal(dupComplete.ok, false);

    // Verified buyer review succeeds once
    const rev = await mf.createReview('u_buyer', order.id, 5, 'Travail impeccable !');
    assert.equal(rev.ok, true);
    const dupRev = await mf.createReview('u_buyer', order.id, 4, 'Second review');
    assert.equal(dupRev.ok, false);
  } finally {
    cleanup();
  }
});

test('missions, digital shop secure download, withdrawals guard & admin rejection refund', async () => {
  const { adapter, mf, cleanup } = createTempDb();
  try {
    await insertUser(adapter, 'u_comp', 'comp@test.com', 'Entreprise Atlas');
    await insertUser(adapter, 'u_free', 'free@test.com', 'Dev Senior');
    await insertUser(adapter, 'u_admin', 'admin@test.com', 'Admin Root', 'admin');

    // Mission lifecycle
    const mRes = await mf.createMission('u_comp', {
      title: 'Développer une API sécurisée Node.js',
      description: 'Architecture REST avec authentification et tests automatisés complets.',
      category: 'Programmation',
      budgetFcfa: 100000,
    });
    assert.equal(mRes.ok, true);
    const missionId = mRes.data!.mission.id;

    const appRes = await mf.applyToMission('u_free', missionId, {
      coverLetter: 'Je possède une solide expérience en architecture API et sécurité.',
      proposedPriceFcfa: 90000,
      estimatedDays: 10,
    });
    assert.equal(appRes.ok, true);

    const acceptRes = await mf.acceptMissionApplication('u_comp', String(appRes.data!.applicationId), 'wave');
    assert.equal(acceptRes.ok, true);
    assert.ok(acceptRes.data?.orderRef.startsWith('MF-'));

    // Digital shop product & download ownership check
    const prodRes = await mf.createProduct('u_free', {
      title: 'Guide Architecture SaaS',
      description: 'Un ebook pratique couvrant sécurité, scalabilité et déploiement.',
      productType: 'ebook',
      category: 'Éducation',
      priceFcfa: 10000,
      fileName: 'guide.txt',
      fileMime: 'text/plain',
      fileContentBase64: Buffer.from('Contenu réel du guide SaaS').toString('base64'),
      downloadLimit: 2,
    });
    assert.equal(prodRes.ok, true);
    const productId = prodRes.data!.product.id;

    await mf.addToCart('u_comp', productId);
    await mf.ensureWallet('u_comp');
    await adapter.run('UPDATE mf_wallet_accounts SET available_fcfa = 25000 WHERE user_id = ?', ['u_comp']);

    const co = await mf.checkoutCartWithWallet('u_comp');
    assert.equal(co.ok, true);
    assert.equal(co.data?.purchasedCount, 1);

    const purchases = await mf.listMyPurchases('u_comp');
    assert.equal(purchases.length, 1);
    const purchaseId = String(purchases[0].purchase_id);

    // Stranger cannot download purchase
    const forbiddenDl = await mf.downloadPurchaseFile('u_free', purchaseId);
    assert.equal(forbiddenDl.ok, false);
    assert.equal(forbiddenDl.status, 403);

    // Buyer downloads up to limit
    const dl1 = await mf.downloadPurchaseFile('u_comp', purchaseId);
    assert.equal(dl1.ok, true);
    assert.equal(Buffer.from(dl1.data!.contentBase64, 'base64').toString('utf8'), 'Contenu réel du guide SaaS');

    // Withdrawal guard & admin rejection refund
    const sellerBalanceBefore = (await mf.ensureWallet('u_free')).availableFcfa;
    assert.equal(sellerBalanceBefore, 9000); // 10000 - 10% commission
    const tooMuch = await mf.requestWithdrawal('u_free', 'wave', 20000, '+221770000000');
    assert.equal(tooMuch.ok, false);

    const wd = await mf.requestWithdrawal('u_free', 'wave', 5000, '+221770000000');
    assert.equal(wd.ok, true);
    assert.equal((await mf.ensureWallet('u_free')).availableFcfa, 4000);

    // Admin rejects => refunded to seller wallet
    const rej = await mf.adminProcessWithdrawal(
      'u_admin',
      'admin@test.com',
      wd.data!.withdrawalId,
      'rejected',
      'Numéro à vérifier'
    );
    assert.equal(rej.ok, true);
    assert.equal((await mf.ensureWallet('u_free')).availableFcfa, 9000);
  } finally {
    cleanup();
  }
});

test('messaging block, admin global settings persistence & honest AI unconfigured response', async () => {
  const { adapter, mf, cleanup } = createTempDb();
  try {
    await insertUser(adapter, 'u_a', 'a@test.com', 'User A');
    await insertUser(adapter, 'u_b', 'b@test.com', 'User B');
    await insertUser(adapter, 'u_adm', 'adm@test.com', 'Admin', 'admin');

    const conv = await mf.getOrCreateConversation('u_a', 'u_b', 'Projet Web');
    assert.equal(conv.ok, true);
    const send1 = await mf.sendMessage('u_a', conv.data!.conversationId, 'Bonjour, disponible ?');
    assert.equal(send1.ok, true);
    await mf.blockConversation('u_b', conv.data!.conversationId);
    const sendBlocked = await mf.sendMessage('u_a', conv.data!.conversationId, 'Encore là ?');
    assert.equal(sendBlocked.ok, false);
    assert.equal(sendBlocked.status, 403);

    const updatedSettings = await mf.updatePlatformSettings('u_adm', 'adm@test.com', {
      commissionPct: 12.5,
      minWithdrawalFcfa: 10000,
    });
    assert.equal(updatedSettings.commissionPct, 12.5);
    assert.equal(updatedSettings.minWithdrawalFcfa, 10000);

    // Honest AI behavior without GEMINI_API_KEY
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const aiRes = await runMoneyflowAiTask({
        taskType: 'draft_listing',
        prompt: 'Service de création de site web moderne',
      });
      assert.equal(aiRes.ok, false);
      assert.equal(aiRes.status, 503);
      assert.equal(aiRes.code, 'AI_UNCONFIGURED');
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  } finally {
    cleanup();
  }
});
