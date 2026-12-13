import React, { Suspense, lazy } from 'react';
import { AppShell } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { NexusProvider, useNexus } from './state/NexusContext';

const named = <T extends Record<string, React.ComponentType>>(
  loader: () => Promise<T>,
  key: keyof T,
) => lazy(() => loader().then((m) => ({ default: m[key] as React.ComponentType })));

const AboutPage = named(() => import('./pages/AboutPage'), 'AboutPage');
const AccountPage = named(() => import('./pages/AccountPage'), 'AccountPage');
const AgentsPage = named(() => import('./pages/AgentsPage'), 'AgentsPage');
const AnalyticsPage = named(() => import('./pages/AnalyticsPage'), 'AnalyticsPage');
const ApiPlatformPage = named(() => import('./pages/ApiPlatformPage'), 'ApiPlatformPage');
const ApprovalsPage = named(() => import('./pages/ApprovalsPage'), 'ApprovalsPage');
const AuditLogsPage = named(() => import('./pages/AuditLogsPage'), 'AuditLogsPage');
const BillingPage = named(() => import('./pages/BillingPage'), 'BillingPage');
const DashboardPage = named(() => import('./pages/DashboardPage'), 'DashboardPage');
const DocumentationPage = named(() => import('./pages/DocumentationPage'), 'DocumentationPage');
const FeaturesPage = named(() => import('./pages/FeaturesPage'), 'FeaturesPage');
const IntegrationsPage = named(() => import('./pages/IntegrationsPage'), 'IntegrationsPage');
const MessagingClientPage = named(() => import('./pages/MessagingClientPage'), 'MessagingClientPage');
const OrganizationsPage = named(() => import('./pages/OrganizationsPage'), 'OrganizationsPage');
const OwnerSpacePage = named(() => import('./pages/OwnerSpacePage'), 'OwnerSpacePage');
const PoliciesPage = named(() => import('./pages/PoliciesPage'), 'PoliciesPage');
const PricingPage = named(() => import('./pages/PricingPage'), 'PricingPage');
const SettingsPage = named(() => import('./pages/SettingsPage'), 'SettingsPage');
const SimulatorPage = named(() => import('./pages/SimulatorPage'), 'SimulatorPage');
const SubscriptionsPage = named(() => import('./pages/SubscriptionsPage'), 'SubscriptionsPage');
const SupportPage = named(() => import('./pages/SupportPage'), 'SupportPage');

const PageFallback: React.FC = () => (
  <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-live="polite">
    <span className="h-6 w-6 animate-spin rounded-full border-2 border-blue-500/30 border-t-blue-500" />
    <span className="sr-only">Chargement…</span>
  </div>
);

const ActivePage: React.FC = () => {
  const { currentPage } = useNexus();

  switch (currentPage) {
    case 'landing':
      return <LandingPage />;
    case 'features':
      return <FeaturesPage />;
    case 'pricing':
      return <PricingPage />;
    case 'support':
      return <SupportPage />;
    case 'dashboard':
      return <DashboardPage />;
    case 'subscriptions':
      return <SubscriptionsPage />;
    case 'billing':
      return <BillingPage />;
    case 'agents':
      return <AgentsPage />;
    case 'policies':
      return <PoliciesPage />;
    case 'simulator':
      return <SimulatorPage />;
    case 'approvals':
      return <ApprovalsPage />;
    case 'audit':
      return <AuditLogsPage />;
    case 'analytics':
      return <AnalyticsPage />;
    case 'organizations':
      return <OrganizationsPage />;
    case 'integrations':
      return <IntegrationsPage />;
    case 'api':
      return <ApiPlatformPage />;
    case 'messaging':
      return <MessagingClientPage />;
    case 'owner-control':
    case 'owner-revenue':
    case 'owner-clients':
    case 'owner-contacts':
    case 'owner-messaging':
    case 'owner-security':
      return <OwnerSpacePage />;
    case 'settings':
      return <SettingsPage />;
    case 'documentation':
      return <DocumentationPage />;
    case 'about':
      return <AboutPage />;
    case 'account':
      return <AccountPage />;
    default:
      return <LandingPage />;
  }
};

const ActivePageRouter: React.FC = () => (
  <Suspense fallback={<PageFallback />}>
    <ActivePage />
  </Suspense>
);

export default function App() {
  return (
    <NexusProvider>
      <AppShell>
        <ActivePageRouter />
      </AppShell>
    </NexusProvider>
  );
}
