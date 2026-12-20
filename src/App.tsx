import React from 'react';
import { AppShell } from './moneyflow/components/AppShell';
import { OfflineIndicator } from './moneyflow/components/OfflineIndicator';
import { MoneyFlowProvider, useMoneyFlow } from './moneyflow/context/MoneyFlowContext';
import { AdminDashboardPage } from './moneyflow/pages/AdminDashboardPage';
import { AiAssistantPage } from './moneyflow/pages/AiAssistantPage';
import { AuthPages } from './moneyflow/pages/AuthPages';
import { ClientDashboardPage } from './moneyflow/pages/ClientDashboardPage';
import { LandingPage } from './moneyflow/pages/LandingPage';
import { MarketplacePage } from './moneyflow/pages/MarketplacePage';
import { MessagingPage } from './moneyflow/pages/MessagingPage';
import { MissionsPage } from './moneyflow/pages/MissionsPage';
import { NotificationsAndClaimsPage } from './moneyflow/pages/NotificationsAndClaimsPage';
import { SellerDashboardPage } from './moneyflow/pages/SellerDashboardPage';
import { SettingsPage } from './moneyflow/pages/SettingsPage';
import { ShopPage } from './moneyflow/pages/ShopPage';
import { WalletPage } from './moneyflow/pages/WalletPage';

const ToastBanner: React.FC = () => {
  const { toast } = useMoneyFlow();
  if (!toast) return null;
  const color =
    toast.type === 'success'
      ? 'bg-[#16C7B2] text-[#101B35]'
      : toast.type === 'error'
        ? 'bg-rose-600 text-white'
        : 'bg-[#101B35] text-white border border-white/20';
  return (
    <div
      role="status"
      className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl px-4 py-3 text-xs font-bold shadow-xl ${color}`}
    >
      {toast.message}
    </div>
  );
};

const MoneyFlowRouter: React.FC = () => {
  const { page, user, loadingAuth } = useMoneyFlow();

  if (page === 'landing') return <LandingPage />;
  if (page === 'login') return <AuthPages mode="login" />;
  if (page === 'register') return <AuthPages mode="register" />;
  if (page === 'verify') return <AuthPages mode="verify" />;
  if (page === 'forgot') return <AuthPages mode="forgot" />;

  // Publicly browsable views wrapped in AppShell
  if (page === 'client-services') {
    return (
      <AppShell>
        <MarketplacePage mode="services" />
      </AppShell>
    );
  }
  if (page === 'client-freelancers') {
    return (
      <AppShell>
        <MarketplacePage mode="freelancers" />
      </AppShell>
    );
  }
  if (page === 'client-missions') {
    return (
      <AppShell>
        <MissionsPage mode="browse" />
      </AppShell>
    );
  }
  if (page === 'shop') {
    return (
      <AppShell>
        <ShopPage />
      </AppShell>
    );
  }
  if (page === 'client-help') {
    return (
      <AppShell>
        <NotificationsAndClaimsPage mode="help" />
      </AppShell>
    );
  }

  // Protected routes require login
  if (!loadingAuth && !user) {
    return <AuthPages mode="login" />;
  }

  const renderInner = () => {
    if (page === 'ai-assistant') return <AiAssistantPage />;
    if (page === 'client-messages' || page === 'seller-messages') return <MessagingPage />;
    if (page === 'client-notifications') return <NotificationsAndClaimsPage mode="notifications" />;
    if (page === 'client-claims') return <NotificationsAndClaimsPage mode="claims" />;
    if (page === 'client-settings') return <SettingsPage defaultTab="account" />;
    if (page === 'seller-settings') return <SettingsPage defaultTab="seller" />;
    if (page === 'seller-wallet') return <WalletPage defaultTab="wallet" />;
    if (page === 'seller-withdrawals') return <WalletPage defaultTab="withdrawals" />;
    if (page === 'seller-missions') return <MissionsPage mode="mine" />;
    if (page === 'seller-applications') return <MissionsPage mode="applications" />;
    if (page.startsWith('seller-')) return <SellerDashboardPage section={page} />;
    if (page.startsWith('admin-')) return <AdminDashboardPage section={page} />;
    return <ClientDashboardPage section={page} />;
  };

  return <AppShell>{renderInner()}</AppShell>;
};

export default function App() {
  return (
    <MoneyFlowProvider>
      <MoneyFlowRouter />
      <ToastBanner />
      <OfflineIndicator />
    </MoneyFlowProvider>
  );
}
