import React from 'react';
import { AppShell } from './components/AppShell';
import { AboutPage } from './pages/AboutPage';
import { AccountPage } from './pages/AccountPage';
import { AgentsPage } from './pages/AgentsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ApiPlatformPage } from './pages/ApiPlatformPage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { BillingPage } from './pages/BillingPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentationPage } from './pages/DocumentationPage';
import { FeaturesPage } from './pages/FeaturesPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { LandingPage } from './pages/LandingPage';
import { MessagingClientPage } from './pages/MessagingClientPage';
import { OrganizationsPage } from './pages/OrganizationsPage';
import { OwnerSpacePage } from './pages/OwnerSpacePage';
import { PoliciesPage } from './pages/PoliciesPage';
import { PresentationPage } from './pages/PresentationPage';
import { SettingsPage } from './pages/SettingsPage';
import { SimulatorPage } from './pages/SimulatorPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { NexusProvider, useNexus } from './state/NexusContext';

const ActivePageRouter: React.FC = () => {
  const { currentPage } = useNexus();

  switch (currentPage) {
    case 'landing':
      return <LandingPage />;
    case 'presentation':
      return <PresentationPage />;
    case 'features':
      return <FeaturesPage />;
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
    case 'owner-auth-diagnostics':
      return <OwnerSpacePage />;
    case 'settings':
      return <SettingsPage />;
    case 'documentation':
      return <DocumentationPage />;
    case 'about':
      return <AboutPage />;
    case 'register':
      return <AccountPage initialAuthView="register" />;
    case 'login':
      return <AccountPage initialAuthView="login" />;
    case 'verify-code':
      return <AccountPage initialAuthView="verify" />;
    case 'forgot-password':
      return <AccountPage initialAuthView="forgot" />;
    case 'account':
      return <AccountPage />;
    default:
      return <LandingPage />;
  }
};

export default function App() {
  return (
    <NexusProvider>
      <AppShell>
        <ActivePageRouter />
      </AppShell>
    </NexusProvider>
  );
}
