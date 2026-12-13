import { ActionCategory, Language, RuleId } from '../types/nexus';

export interface TranslationPack {
  tagline: string;
  company: {
    name: string;
    product: string;
    founderName: string;
    founderRole: string;
    foundedBy: string;
    founderShort: string;
    vision: string;
    founderBioParagraph1: string;
    founderBioParagraph2: string;
  };
  prototypeBanner: string;
  nav: {
    landing: string;
    presentation: string;
    features: string;
    dashboard: string;
    subscriptions: string;
    billing: string;
    agents: string;
    policies: string;
    simulator: string;
    approvals: string;
    audit: string;
    analytics: string;
    settings: string;
    documentation: string;
    about: string;
    account: string;
    register: string;
    login: string;
    verifyCode: string;
    forgotPassword: string;
    organizations: string;
    integrations: string;
    api: string;
    messaging: string;
    ownerControl: string;
    ownerRevenue: string;
    ownerClients: string;
    ownerContacts: string;
    ownerMessaging: string;
    ownerSecurity: string;
    overviewGroup: string;
    authGroup: string;
    governanceGroup: string;
    enterpriseSpaceGroup: string;
    ownerSpaceGroup: string;
    systemGroup: string;
  };
  common: {
    openDashboard: string;
    openSimulator: string;
    signIn: string;
    createAccount: string;
    signOut: string;
    save: string;
    saved: string;
    cancel: string;
    reset: string;
    search: string;
    filter: string;
    all: string;
    enabled: string;
    disabled: string;
    pending: string;
    approved: string;
    rejected: string;
    allow: string;
    block: string;
    humanApprovalRequired: string;
    requestId: string;
    agent: string;
    action: string;
    category: string;
    amount: string;
    decision: string;
    rule: string;
    timestamp: string;
    status: string;
    description: string;
    noResults: string;
    demoNoticeShort: string;
    demoModeLabel: string;
    accountModeLabel: string;
    permissionRestricted: string;
  };
  categories: Record<ActionCategory, string>;
  rules: Record<RuleId, { title: string; summary: string }>;
  landing: {
    eyebrow: string;
    headline: string;
    intro: string;
    ctaPrimary: string;
    ctaSecondary: string;
    ctaAccount: string;
    howTitle: string;
    howSubtitle: string;
    steps: Array<{ num: string; title: string; body: string }>;
    featuresTitle: string;
    featuresSubtitle: string;
    features: Array<{ title: string; body: string }>;
    founderSectionTitle: string;
    founderProfileBtn: string;
    prototypeTitle: string;
    prototypeBody: string;
    prototypeBullets: string[];
    footerMission: string;
  };
  dashboard: {
    title: string;
    personalTitle: string;
    subtitle: string;
    sampleNotice: string;
    accountNotice: string;
    switchToDemo: string;
    switchToAccount: string;
    emptyAccountTitle: string;
    emptyAccountBody: string;
    loadTemplatesBtn: string;
    kpiTotal: string;
    kpiApproved: string;
    kpiBlocked: string;
    kpiPending: string;
    kpiAgents: string;
    dailyChartTitle: string;
    dailyChartSub: string;
    distributionTitle: string;
    securityOverviewTitle: string;
    maxCapLabel: string;
    prohibitedCountLabel: string;
    approvalCountLabel: string;
    recentActivityTitle: string;
    viewAllLogs: string;
    reviewPending: string;
  };
  agents: {
    title: string;
    subtitle: string;
    registerTitle: string;
    nameLabel: string;
    namePlaceholder: string;
    purposeLabel: string;
    purposePlaceholder: string;
    categoryLabel: string;
    registerBtn: string;
    registryTitle: string;
    demoId: string;
    created: string;
    toggleEnable: string;
    toggleDisable: string;
    viewActivity: string;
    activityFor: string;
    noActivityForAgent: string;
    closePanel: string;
    errName: string;
    errPurpose: string;
  };
  policies: {
    title: string;
    subtitle: string;
    orderNotice: string;
    maxAmountLabel: string;
    maxAmountHelp: string;
    categoryMatrixTitle: string;
    categoryMatrixHelp: string;
    modeAllow: string;
    modeApproval: string;
    modeBlock: string;
    modeUnmapped: string;
    agentOverridesTitle: string;
    agentOverridesHelp: string;
    overrideInherit: string;
    overrideApproval: string;
    overrideReadOnly: string;
    overrideBlocked: string;
    savePolicy: string;
    resetPolicy: string;
    evalOrderTitle: string;
    errAmount: string;
  };
  simulator: {
    title: string;
    subtitle: string;
    disclaimer: string;
    presetsTitle: string;
    agentLabel: string;
    selectAgent: string;
    actionLabel: string;
    actionPlaceholder: string;
    categoryLabel: string;
    amountLabel: string;
    descriptionLabel: string;
    descriptionPlaceholder: string;
    checkActionBtn: string;
    testIncompleteBtn: string;
    resultTitle: string;
    emptyResult: string;
    triggeredRuleLabel: string;
    explanationLabel: string;
    goToApprovals: string;
    bannerAllow: string;
    bannerBlock: string;
    bannerApproval: string;
    errAgent: string;
    errAction: string;
    errAmount: string;
    errDescription: string;
  };
  approvals: {
    title: string;
    subtitle: string;
    disclaimer: string;
    reasonLabel: string;
    ruleLabel: string;
    approveBtn: string;
    rejectBtn: string;
    reviewedAt: string;
    filterAll: string;
    filterPending: string;
    filterApproved: string;
    filterRejected: string;
    emptyTitle: string;
    emptyBody: string;
    blockedUntilApproved: string;
  };
  audit: {
    title: string;
    subtitle: string;
    disclaimer: string;
    searchPlaceholder: string;
    showingCount: string;
    detailsLabel: string;
    humanApprovedRule: string;
    humanRejectedRule: string;
  };
  analytics: {
    title: string;
    subtitle: string;
    sampleNotice: string;
    requestsOverTime: string;
    approvalVsBlock: string;
    pendingRatio: string;
    topRulesTitle: string;
    triggersLabel: string;
  };
  settings: {
    title: string;
    subtitle: string;
    appNameLabel: string;
    languageLabel: string;
    themeLabel: string;
    themeDark: string;
    themeLight: string;
    policyQuickLabel: string;
    saveSettings: string;
    companySectionTitle: string;
    companyNameLabel: string;
    productNameLabel: string;
    founderSectionTitle: string;
    founderNameLabel: string;
    founderPositionLabel: string;
    resetSectionTitle: string;
    resetSectionBody: string;
    resetBtn: string;
    resetConfirmBtn: string;
    resetDone: string;
  };
  docs: {
    title: string;
    subtitle: string;
    sections: Array<{ title: string; body: string; items?: string[] }>;
  };
  about: {
    title: string;
    subtitle: string;
    companyCardTitle: string;
    visionLabel: string;
    founderCardTitle: string;
    founderLabel: string;
    openDashboardBtn: string;
    openAccountBtn: string;
  };
  account: {
    title: string;
    subtitle: string;
    signInTab: string;
    registerTab: string;
    forgotTab: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    emailLabel: string;
    emailPlaceholder: string;
    orgLabel: string;
    orgPlaceholder: string;
    passwordLabel: string;
    confirmPasswordLabel: string;
    confirmPasswordPlaceholder: string;
    rememberMeLabel: string;
    passwordHint: string;
    newPasswordLabel: string;
    verificationCodeLabel: string;
    verificationTitle: string;
    verificationSubtitle: string;
    verifyEmailBtn: string;
    resendCodeBtn: string;
    backToLoginBtn: string;
    forgotLink: string;
    sendResetCodeBtn: string;
    resetPasswordBtn: string;
    resetSuccessMsg: string;
    previewCodeNotice: string;
    emailSentNotice: string;
    submitSignIn: string;
    submitRegister: string;
    continueDemoBtn: string;
    personalDashboardTitle: string;
    editProfileBtn: string;
    saveProfileBtn: string;
    cancelEditBtn: string;
    profileSavedMsg: string;
    recentPersonalActivityTitle: string;
    recentPersonalActivityEmpty: string;
    accountIdLabel: string;
    memberSinceLabel: string;
    organizationLabel: string;
    roleLabel: string;
    roleAdmin: string;
    roleClient: string;
    emailStatusLabel: string;
    emailVerifiedBadge: string;
    emailUnverifiedBadge: string;
    activeModeLabel: string;
    usePersonalBtn: string;
    useDemoBtn: string;
    openPersonalDashboard: string;
    seedTemplatesBtn: string;
    seedDone: string;
    sessionsTitle: string;
    sessionsSubtitle: string;
    currentDeviceBadge: string;
    revokeSessionBtn: string;
    refreshSessionsBtn: string;
    adminClaimTitle: string;
    adminClaimBody: string;
    adminSecretLabel: string;
    adminClaimBtn: string;
    adminPanelTitle: string;
    adminPanelSubtitle: string;
    adminSuspendBtn: string;
    adminActivateBtn: string;
    roleSelectLabel: string;
    permissionsLabel: string;
    permAgents: string;
    permPolicies: string;
    permSimulate: string;
    permApprovals: string;
    adminAuditLogsTitle: string;
    adminAuditLogsSubtitle: string;
    adminAuditLogsEmpty: string;
    statusActive: string;
    statusSuspended: string;
    backendHealthTitle: string;
    backendOnline: string;
    backendOffline: string;
    recheckBackendBtn: string;
    backendTitle: string;
    backendBody: string;
    backendBullets: string[];
    errFullName: string;
    errEmail: string;
    errPassword: string;
    errPasswordMismatch: string;
    errCode: string;
  };
  saas: {
    plansTitle: string;
    plansSubtitle: string;
    starterBadge: string;
    proBadge: string;
    recommendedLabel: string;
    perMonth: string;
    includedFreeAgent: string;
    noIncludedAgents: string;
    extraAgentRate: string;
    calculatorTitle: string;
    calculatorLabel: string;
    calculatorTotal: string;
    selectPlanBtn: string;
    upgradeToProBtn: string;
    currentPlanBtn: string;
    wavePayBtn: string;
    waveVerifyBtn: string;
    waveConfigNeededTitle: string;
    waveConfigNeededBody: string;
    wavePendingNotice: string;
    billingTitle: string;
    billingSubtitle: string;
    noSubscriptionTitle: string;
    noSubscriptionBody: string;
    renewBtn: string;
    changePlanBtn: string;
    createAgentBtn: string;
    expiringSoonWarning: string;
    expiredSuspendedWarning: string;
    paymentsTitle: string;
    invoicesTitle: string;
    invoiceNumber: string;
    orderReference: string;
    amountFcfa: string;
    planLabel: string;
    expiryDate: string;
    quotaLabel: string;
    monthlyRate: string;
    includedTag: string;
    extraTag: string;
    pendingPaymentTag: string;
    suspendedUnpaidTag: string;
    editAgentBtn: string;
    deleteAgentBtn: string;
    quotaLimitTitle: string;
    confirmExtraAgentBtn: string;
    adminRevenueLabel: string;
    adminClientsLabel: string;
    adminActiveSubsLabel: string;
    adminExpiredSubsLabel: string;
    adminAgentsLabel: string;
    adminConfirmedPayLabel: string;
    adminInspectBtn: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationPack> = {
  en: {
    tagline: 'Trust. Control. Intelligence.',
    company: {
      name: 'NEXUS',
      product: 'NEXUS AI GATEWAY',
      founderName: 'Adama Watt',
      founderRole: 'Founder & Chief Executive Officer',
      foundedBy: 'Founded by Adama Watt',
      founderShort: 'Adama Watt — Founder & CEO',
      vision:
        'Build a global technology infrastructure for the governance, authorization and security of autonomous AI agents.',
      founderBioParagraph1:
        'Adama Watt is the founder and Chief Executive Officer of NEXUS, a technology project focused on AI agent governance, authorization and controlled execution.',
      founderBioParagraph2:
        'His vision is to contribute to a future where autonomous artificial intelligence operates with greater transparency, accountability and control.',
    },
    prototypeBanner:
      'NEXUS AI GATEWAY enforces deterministic policy verification across simulated requests and Public API v1 SDK integrations. External email, SMS, and payment connectors remain strictly gated until configured via server secrets.',
    nav: {
      landing: 'Home',
      presentation: 'NEXUS Overview',
      features: 'Capabilities',
      dashboard: 'Dashboard',
      subscriptions: 'Pricing',
      billing: 'Subscription & Billing',
      agents: 'My Agents',
      policies: 'Security Policies',
      simulator: 'Action Simulator',
      approvals: 'Approval Center',
      audit: 'Security Logs',
      analytics: 'Analytics',
      settings: 'Account Settings',
      documentation: 'Documentation',
      about: 'About & Founder',
      account: 'Account & Access',
      register: 'Sign Up',
      login: 'Sign In',
      verifyCode: 'Code Verification',
      forgotPassword: 'Forgot Password',
      organizations: 'Organizations & Teams',
      integrations: 'Connectors & Apps',
      api: 'API Keys',
      messaging: 'Support',
      ownerControl: 'Administration',
      ownerRevenue: 'Owner: Revenue & Catalog',
      ownerClients: 'Owner: Clients & Orgs',
      ownerContacts: 'Owner: Contact Queue',
      ownerMessaging: 'Owner: Direct Inbox',
      ownerSecurity: 'Owner: Security & Alerts',
      overviewGroup: 'Platform',
      authGroup: 'Access & Verification',
      governanceGroup: 'Governance & Control',
      enterpriseSpaceGroup: 'Enterprise Workspace',
      ownerSpaceGroup: 'NEXUS Owner Space',
      systemGroup: 'Company & System',
    },
    common: {
      openDashboard: 'Open Dashboard',
      openSimulator: 'Launch Simulator',
      signIn: 'Sign In',
      createAccount: 'Create Account',
      signOut: 'Sign Out',
      save: 'Save Changes',
      saved: 'Changes saved',
      cancel: 'Cancel',
      reset: 'Reset',
      search: 'Search',
      filter: 'Filter',
      all: 'All',
      enabled: 'Enabled',
      disabled: 'Disabled',
      pending: 'Pending',
      approved: 'Approved',
      rejected: 'Rejected',
      allow: 'ALLOW',
      block: 'BLOCK',
      humanApprovalRequired: 'HUMAN APPROVAL REQUIRED',
      requestId: 'Request ID',
      agent: 'Agent',
      action: 'Requested Action',
      category: 'Category',
      amount: 'Amount',
      decision: 'Decision',
      rule: 'Triggered Policy',
      timestamp: 'Timestamp',
      status: 'Status',
      description: 'Description',
      noResults: 'No matching records found.',
      demoNoticeShort: 'Demo Mode (Local Sandbox)',
      demoModeLabel: 'Demo Mode',
      accountModeLabel: 'Personal Account',
      permissionRestricted: 'Action restricted: your account administrator has disabled this permission.',
    },
    categories: {
      read_reporting: 'Read & Reporting',
      system_monitoring: 'System Monitoring',
      external_communication: 'External Communication',
      financial_transaction: 'Financial Transaction',
      data_deletion: 'Data Deletion',
      confidential_access: 'Confidential Access',
      unclassified: 'Unclassified / Ambiguous',
    },
    rules: {
      RULE_1: {
        title: 'Rule 1 — Explicit Prohibition',
        summary: 'If an action, category, or agent state is explicitly prohibited, return BLOCK.',
      },
      RULE_2: {
        title: 'Rule 2 — Human Authorization Required',
        summary: 'If an action or agent policy requires human sign-off, return HUMAN APPROVAL REQUIRED.',
      },
      RULE_3: {
        title: 'Rule 3 — Maximum Amount Threshold',
        summary: 'If the simulated amount exceeds the configured policy ceiling, return BLOCK.',
      },
      RULE_4: {
        title: 'Rule 4 — Policy Compliant',
        summary: 'If the action is in an allowed category and passes all checks, return ALLOW.',
      },
      RULE_5: {
        title: 'Rule 5 — Incomplete or Unclassified Guard',
        summary: 'If the request is incomplete or cannot be evaluated safely, return HUMAN APPROVAL REQUIRED.',
      },
    },
    landing: {
      eyebrow: 'NEXUS AI GATEWAY · VERSION 1.1',
      headline: 'Deterministic governance between autonomous AI agents and enterprise actions.',
      intro:
        'NEXUS acts as an explicit policy control layer before any simulated agent action proceeds. Every request is inspected deterministically against organizational limits, category rules, and human approval checkpoints.',
      ctaPrimary: 'Open Dashboard',
      ctaSecondary: 'Try Action Simulator',
      ctaAccount: 'Create Account / Sign In',
      howTitle: 'How the NEXUS Control Layer Works',
      howSubtitle:
        'Every agent intent passes through a predictable, deterministic verification pipeline before an outcome is issued.',
      steps: [
        {
          num: '01.',
          title: 'Agent Intent Submission',
          body: 'An AI agent requests a specific tool execution—such as reading a report, sending an outbound message, or initiating a simulated transfer—tagged with metadata and amount.',
        },
        {
          num: '02.',
          title: 'Deterministic Policy Check',
          body: 'NEXUS evaluates the request against five ordered policy rules: explicit prohibitions, human authorization scopes, maximum monetary limits, and payload completeness.',
        },
        {
          num: '03.',
          title: 'Controlled Outcome & Audit',
          body: 'The gateway returns ALLOW, BLOCK, or HUMAN APPROVAL REQUIRED with a transparent explanation, rule reference, and isolated workspace log entry.',
        },
      ],
      featuresTitle: 'Core Governance Capabilities',
      featuresSubtitle: 'Designed for AI developers, fintech companies, and enterprise platform teams.',
      features: [
        {
          title: 'Personal Accounts & Isolated Workspaces',
          body: 'Create a personal account to manage your own agents, security policies, approvals, and audit logs—or switch to Demo Mode anytime for instant testing.',
        },
        {
          title: 'Configurable Policy Engine',
          body: 'Define maximum transaction thresholds, prohibited categories, human-in-the-loop triggers, and agent-specific restrictions.',
        },
        {
          title: 'Human Approval Queue',
          body: 'Route sensitive simulated communications or disbursements to an operator console for explicit approve or reject decisions.',
        },
        {
          title: 'Searchable Audit & Analytics',
          body: 'Inspect every evaluation decision, triggered rule, and approval action with bilingual English and French support.',
        },
      ],
      founderSectionTitle: 'Leadership & Vision',
      founderProfileBtn: 'View Founder Profile',
      prototypeTitle: 'Cloud Infrastructure & Security Readiness',
      prototypeBody:
        'User accounts run on Express / Cloudflare Workers authentication (PBKDF2-SHA256 hashing + HMAC-signed HttpOnly session cookies) backed by SQLite / Cloudflare D1 (nexus-auth-db) with isolated multi-tenant workspaces, per-agent API keys, and Demo Mode sandbox separation.',
      prototypeBullets: [
        'Deterministic 5-rule policy evaluation across both the Action Simulator and Public API v1 (/api/v1/authorize).',
        'Transactional Email (Resend / Brevo), SMS OTP (Twilio / HTTPS Webhook), and FCFA billing (Wave, Orange Money, PayPal) activate explicitly when official server secrets are configured.',
        'Production edge deployment requires applying Cloudflare D1 migrations (0001 through 0013), setting SESSION_SECRET, and configuring VITE_API_BASE_URL.',
      ],
      footerMission:
        'NEXUS · NEXUS AI GATEWAY — Founded by Adama Watt, Founder & CEO.',
    },
    dashboard: {
      title: 'Governance Dashboard',
      personalTitle: 'Personal Governance Dashboard',
      subtitle: 'Operational overview of agent activity, policy outcomes, and pending reviews.',
      sampleNotice: 'Demo Mode — Sample & local sandbox data',
      accountNotice: 'Personal Account — Isolated user workspace',
      switchToDemo: 'Switch to Demo Mode',
      switchToAccount: 'Switch to Personal Account',
      emptyAccountTitle: 'Your personal governance workspace is ready',
      emptyAccountBody:
        'Register your first AI agent or run a deterministic evaluation in the Action Simulator to populate your personal dashboard.',
      loadTemplatesBtn: 'Open AI Agents',
      kpiTotal: 'Simulated Requests',
      kpiApproved: 'Approved Actions',
      kpiBlocked: 'Blocked Actions',
      kpiPending: 'Pending Approvals',
      kpiAgents: 'Registered Agents',
      dailyChartTitle: 'Daily Simulated Activity',
      dailyChartSub: 'Decisions evaluated across recent days',
      distributionTitle: 'Decision Distribution',
      securityOverviewTitle: 'Active Policy Posture',
      maxCapLabel: 'Max Simulated Amount',
      prohibitedCountLabel: 'Prohibited Categories',
      approvalCountLabel: 'Approval-Gated Categories',
      recentActivityTitle: 'Recent Simulated Activity',
      viewAllLogs: 'View Audit Logs',
      reviewPending: 'Review Queue',
    },
    agents: {
      title: 'AI Agent Management',
      subtitle: 'Register agents, manage operational status, and inspect simulated request history.',
      registerTitle: 'Register Agent',
      nameLabel: 'Agent Name',
      namePlaceholder: 'e.g., Vendor Invoice Verifier',
      purposeLabel: 'Operational Purpose',
      purposePlaceholder: 'Describe what simulated tasks this agent performs...',
      categoryLabel: 'Domain Category',
      registerBtn: 'Register Agent',
      registryTitle: 'Registered Agents',
      demoId: 'Agent ID',
      created: 'Created',
      toggleEnable: 'Enable Agent',
      toggleDisable: 'Disable Agent',
      viewActivity: 'View Activity',
      activityFor: 'Simulated Activity for',
      noActivityForAgent: 'No simulated requests recorded for this agent yet.',
      closePanel: 'Close Panel',
      errName: 'Please enter an agent name (at least 3 characters).',
      errPurpose: 'Please provide a clear purpose description (at least 10 characters).',
    },
    policies: {
      title: 'Security Policy Engine',
      subtitle: 'Configure deterministic rules evaluated in a fixed, predictable order prior to simulated execution.',
      orderNotice: 'Rules are always evaluated strictly from Rule 1 through Rule 5 without AI guesswork.',
      maxAmountLabel: 'Maximum Simulated Transaction Amount (USD)',
      maxAmountHelp: 'Requests exceeding this amount are automatically blocked by Rule 3.',
      categoryMatrixTitle: 'Action Category Policy Matrix',
      categoryMatrixHelp: 'Assign each action category to Allowed, Human Approval Required, Prohibited, or Unmapped.',
      modeAllow: 'Allow (Rule 4)',
      modeApproval: 'Require Approval (Rule 2)',
      modeBlock: 'Prohibit (Rule 1)',
      modeUnmapped: 'Unmapped (Rule 5)',
      agentOverridesTitle: 'Agent-Specific Permissions',
      agentOverridesHelp: 'Override default category policies for individual agents.',
      overrideInherit: 'Inherit Category Policy',
      overrideApproval: 'Always Require Human Approval',
      overrideReadOnly: 'Read-Only Scope (Block Writes)',
      overrideBlocked: 'Explicitly Blocked (Rule 1)',
      savePolicy: 'Save Policy Configuration',
      resetPolicy: 'Restore Default Policies',
      evalOrderTitle: 'Fixed Evaluation Order',
      errAmount: 'Maximum amount must be a valid number greater than or equal to 0.',
    },
    simulator: {
      title: 'Action Simulator',
      subtitle: 'Test how NEXUS evaluates an agent request deterministically against your active security policies.',
      disclaimer:
        'Simulation only: Checking an action never executes an actual payment, email, file deletion, or external API call.',
      presetsTitle: 'Quick Demo Scenarios',
      agentLabel: 'AI Agent',
      selectAgent: 'Select a registered agent',
      actionLabel: 'Requested Action',
      actionPlaceholder: 'e.g., Read an authorized report',
      categoryLabel: 'Action Category',
      amountLabel: 'Simulated Amount (USD)',
      descriptionLabel: 'Action Description & Context',
      descriptionPlaceholder: 'Provide context for why the agent is requesting this action...',
      checkActionBtn: 'CHECK ACTION',
      testIncompleteBtn: 'Simulate Incomplete Payload (Rule 5)',
      resultTitle: 'Evaluation Result',
      emptyResult: 'Submit a simulated request on the left to inspect the deterministic policy decision and triggered rule.',
      triggeredRuleLabel: 'Triggered Rule',
      explanationLabel: 'Policy Explanation',
      goToApprovals: 'Open Human Approvals',
      bannerAllow: 'Simulated decision: compliant with active policy rules (no real system executed).',
      bannerBlock: 'Simulated decision: action blocked by deterministic policy rule.',
      bannerApproval: 'Simulated decision: queued in Human Approval Center for explicit operator review.',
      errAgent: 'Please select an AI agent (register one first if your workspace is empty).',
      errAction: 'Please specify the requested action.',
      errAmount: 'Amount must be 0 or a positive number.',
      errDescription: 'Please enter a description of at least 5 characters.',
    },
    approvals: {
      title: 'Human Approval Center',
      subtitle: 'Review simulated agent actions paused by Rule 2 or Rule 5 for explicit human authorization.',
      disclaimer:
        'Simulation notice: Approving or rejecting a request only updates its simulated status and records an entry in the audit log.',
      reasonLabel: 'Reason for Approval',
      ruleLabel: 'Triggered Rule',
      approveBtn: 'Approve request',
      rejectBtn: 'Reject request',
      reviewedAt: 'Reviewed',
      filterAll: 'All',
      filterPending: 'Pending',
      filterApproved: 'Approved',
      filterRejected: 'Rejected',
      emptyTitle: 'No approval requests',
      emptyBody: 'Simulate an email, within-limit payment, or unclassified webhook in the Action Simulator to generate a pending request.',
      blockedUntilApproved: 'Execution blocked — awaiting explicit human approval',
    },
    audit: {
      title: 'Audit Logs',
      subtitle: 'Chronological history of simulated evaluations and human authorization decisions.',
      disclaimer:
        'Demonstration audit log only: Stored in local workspace storage and is NOT a tamper-proof or cryptographically verifiable security audit.',
      searchPlaceholder: 'Search by Request ID, agent, action, or rule...',
      showingCount: 'Showing',
      detailsLabel: 'Evaluation Details',
      humanApprovedRule: 'Human Reviewer — Request Approved',
      humanRejectedRule: 'Human Reviewer — Request Rejected',
    },
    analytics: {
      title: 'Governance Analytics',
      subtitle: 'Consistent visual breakdown of simulated gateway traffic, rule triggers, and approval ratios.',
      sampleNotice: 'Metrics reflect active workspace data',
      requestsOverTime: 'Activity Over Time',
      approvalVsBlock: 'Approved vs. Blocked vs. Human Review',
      pendingRatio: 'Approval Queue Status',
      topRulesTitle: 'Most Frequently Triggered Policies',
      triggersLabel: 'triggers',
    },
    settings: {
      title: 'Settings',
      subtitle: 'Customize application identity, interface language, visual theme, and workspace data.',
      appNameLabel: 'Application Name',
      languageLabel: 'Interface Language',
      themeLabel: 'Interface Theme',
      themeDark: 'Dark Navy (Enterprise Default)',
      themeLight: 'Light Slate',
      policyQuickLabel: 'Quick Policy Ceiling (USD)',
      saveSettings: 'Save Settings',
      companySectionTitle: 'Company Information',
      companyNameLabel: 'Company',
      productNameLabel: 'Product',
      founderSectionTitle: 'Founder Information',
      founderNameLabel: 'Founder & Creator',
      founderPositionLabel: 'Position',
      resetSectionTitle: 'Reset Demo Sandbox Data',
      resetSectionBody:
        'Restore Demo Mode agents, security policies, approval requests, audit logs, and preferences back to initial factory seed data (does not erase signed-in personal accounts).',
      resetBtn: 'Reset Demo Data',
      resetConfirmBtn: 'Confirm Reset Demo Data',
      resetDone: 'Demo data restored to initial defaults.',
    },
    docs: {
      title: 'Documentation & Setup',
      subtitle: 'Control architecture, deterministic policy model, Public API v1, and cloud deployment guide.',
      sections: [
        {
          title: '1. Control Layer Architecture',
          body: 'NEXUS AI GATEWAY sits between autonomous AI agents and enterprise tools (banking APIs, email gateways, file systems, data warehouses). Rather than trusting an agent prompt or LLM judgment alone, every tool invocation must pass a deterministic policy check.',
        },
        {
          title: '2. Deterministic Rule Evaluation Order',
          body: 'Policies are evaluated sequentially in a fixed, reproducible order so identical inputs under identical configurations always yield identical decisions:',
          items: [
            'Rule 1 (BLOCK): Triggers when an agent is disabled, explicitly blocked, restricted to read-only writes, or requests a prohibited category.',
            'Rule 5 (HUMAN APPROVAL REQUIRED): Triggers early if the request payload is incomplete, unclassified, or missing a required transaction amount.',
            'Rule 3 (BLOCK): Triggers when the simulated monetary amount exceeds the configured maximum policy threshold.',
            'Rule 2 (HUMAN APPROVAL REQUIRED): Triggers when the action category or agent override mandates human review before execution.',
            'Rule 4 (ALLOW): Triggers when the action belongs to an explicitly allowed category and satisfies every prior check.',
          ],
        },
        {
          title: '3. Authentication, Channels & Persistent Database Setup',
          body: 'NEXUS AI GATEWAY pairs a separated Demo Mode (browser localStorage) with persistent authenticated accounts powered by Express + Node SQLite (server.ts) or Cloudflare Workers + D1 (worker.ts / wrangler.toml):',
          items: [
            'Password Hashing: PBKDF2-SHA256 (100,000 iterations) with per-user 16-byte random salts and constant-time comparison.',
            'Multi-Device Sessions: Server-persisted sessions in SQLite/D1 verified via HMAC-signed Bearer tokens and HttpOnly cookies, with Remember Me support and per-device revocation.',
            'Email & SMS Verification: Single-use 6-digit codes stored as SHA-256 hashes with live expiry countdown, Resend/Brevo email delivery, and Twilio/Webhook SMS delivery.',
            'Owner Admin Governance: Strict server-side RBAC (role === admin) with first-run owner claim / ADMIN_BOOTSTRAP_SECRET, granular permissions, suspension, and authorized audit log inspection.',
          ],
        },
        {
          title: '4. External Connectors & Deployment Boundaries',
          body: 'External services (Resend, Brevo, Twilio, SMS Webhook, Wave Business, Orange Money, PayPal) never emit simulated confirmations: when credentials are unset, the backend returns HTTP 503 with an explicit configuration code until secrets are deployed.',
        },
      ],
    },
    about: {
      title: 'About NEXUS & Founder Profile',
      subtitle: 'Company mission, governance infrastructure vision, and official leadership profile.',
      companyCardTitle: 'About NEXUS',
      visionLabel: 'Company Vision',
      founderCardTitle: 'Official Founder Profile',
      founderLabel: 'Founder & Chief Executive Officer · NEXUS AI GATEWAY',
      openDashboardBtn: 'Open Governance Dashboard',
      openAccountBtn: 'Personal Account & Access',
    },
    account: {
      title: 'Account, Sessions & Governance Access',
      subtitle: 'Create a verified NEXUS account, manage active sessions across devices, or test safely in Demo Mode.',
      signInTab: 'Sign In',
      registerTab: 'Create Account',
      forgotTab: 'Reset Password',
      fullNameLabel: 'Full Name',
      fullNamePlaceholder: 'e.g., Adama Watt',
      emailLabel: 'Work Email',
      emailPlaceholder: 'name@company.com',
      orgLabel: 'Company / Organization (Optional)',
      orgPlaceholder: 'e.g., NEXUS',
      passwordLabel: 'Password',
      confirmPasswordLabel: 'Confirm Password',
      confirmPasswordPlaceholder: 'Re-enter your password',
      rememberMeLabel: 'Remember me for 30 days (secure session)',
      passwordHint: 'Minimum 8 characters including at least 1 letter and 1 digit.',
      newPasswordLabel: 'New Password',
      verificationCodeLabel: '6-Digit Verification Code',
      verificationTitle: 'Verify Your Email Address',
      verificationSubtitle: 'Enter the 6-digit verification code associated with your email to activate your personal workspace.',
      verifyEmailBtn: 'Verify Email & Sign In',
      resendCodeBtn: 'Resend Code',
      backToLoginBtn: 'Back to Sign In',
      forgotLink: 'Forgot password?',
      sendResetCodeBtn: 'Send Reset Code',
      resetPasswordBtn: 'Update Password & Revoke Old Sessions',
      resetSuccessMsg: 'Password updated successfully. All prior sessions were revoked—please sign in with your new password.',
      previewCodeNotice: 'Email provider (RESEND_API_KEY) not configured on this server — preview verification code:',
      emailSentNotice: 'If the address is eligible, a verification/reset code has been dispatched via transactional email.',
      submitSignIn: 'Sign In to Personal Account',
      submitRegister: 'Create Personal Account',
      continueDemoBtn: 'Continue in Demo Mode (Testing Sandbox)',
      personalDashboardTitle: 'Personal Account Dashboard',
      editProfileBtn: 'Edit Profile',
      saveProfileBtn: 'Save Profile',
      cancelEditBtn: 'Cancel',
      profileSavedMsg: 'Personal profile updated successfully.',
      recentPersonalActivityTitle: 'Recent Personal History',
      recentPersonalActivityEmpty: 'No simulated actions recorded in your personal workspace yet.',
      accountIdLabel: 'Account ID',
      memberSinceLabel: 'Member Since',
      organizationLabel: 'Organization',
      roleLabel: 'Access Role',
      roleAdmin: 'NEXUS Administrator',
      roleClient: 'Client Account',
      emailStatusLabel: 'Email Verification',
      emailVerifiedBadge: 'Verified',
      emailUnverifiedBadge: 'Unverified',
      activeModeLabel: 'Active Workspace Mode',
      usePersonalBtn: 'Use Personal Account Workspace',
      useDemoBtn: 'Switch to Demo Mode Sandbox',
      openPersonalDashboard: 'Open Governance Dashboard',
      seedTemplatesBtn: 'Populate Starter Agents & Sample History',
      seedDone: 'Starter agents and sample records added to your personal workspace.',
      sessionsTitle: 'Active Devices & Sessions',
      sessionsSubtitle: 'Sessions authenticated across browsers or devices for this account.',
      currentDeviceBadge: 'Current Session',
      revokeSessionBtn: 'Revoke',
      refreshSessionsBtn: 'Refresh',
      adminClaimTitle: 'Owner Admin Setup (NEXUS)',
      adminClaimBody: 'No owner administrator is assigned yet. Claim the NEXUS Administrator role to manage client accounts.',
      adminSecretLabel: 'Admin Bootstrap Secret (Optional if first-run)',
      adminClaimBtn: 'Claim NEXUS Admin Role',
      adminPanelTitle: 'NEXUS Client Administration',
      adminPanelSubtitle: 'Manage client accounts, roles, granular permissions, suspensions, and authorized audit logs.',
      adminSuspendBtn: 'Suspend',
      adminActivateBtn: 'Reactivate',
      roleSelectLabel: 'Role',
      permissionsLabel: 'Permissions',
      permAgents: 'Agents',
      permPolicies: 'Policies',
      permSimulate: 'Simulator',
      permApprovals: 'Approvals',
      adminAuditLogsTitle: 'Authorized Client Activity Logs',
      adminAuditLogsSubtitle: 'Latest deterministic policy evaluations across registered client workspaces.',
      adminAuditLogsEmpty: 'No client activity logs recorded yet.',
      statusActive: 'Active',
      statusSuspended: 'Suspended',
      backendHealthTitle: 'Authentication Server Status',
      backendOnline: 'Connected',
      backendOffline: 'Unreachable',
      recheckBackendBtn: 'Recheck Connection',
      backendTitle: 'Backend & Persistent Database Architecture',
      backendBody:
        'Accounts, sessions, rate limits, and isolated client workspaces run on SQLite / Cloudflare D1 with PBKDF2-SHA256 hashing, Bearer + HttpOnly session validation, and server-side RBAC.',
      backendBullets: [
        'Persistent SQL Database: Stores users, active sessions, brute-force counters, and isolated per-user workspaces.',
        'Cloudflare Workers + D1 Ready: Compatible with Express (server.ts) and Cloudflare Workers + D1 (worker.ts / wrangler.toml).',
        'Demo Mode Separation: Demo Mode operates strictly in browser localStorage and never accesses client database rows.',
      ],
      errFullName: 'Full name must be at least 2 characters.',
      errEmail: 'Please enter a valid email address.',
      errPassword: 'Password must be at least 8 characters and include at least 1 letter and 1 digit.',
      errPasswordMismatch: 'Password confirmation does not match.',
      errCode: 'Please enter the 6-digit verification code.',
    },
    saas: {
      plansTitle: 'Commercial Subscriptions (FCFA)',
      plansSubtitle:
        'Simple monthly plans billed in FCFA via Wave, Orange Money, or PayPal.',
      starterBadge: 'STARTER',
      proBadge: 'PRO',
      recommendedLabel: '1 Agent Included Free',
      perMonth: '/ month',
      includedFreeAgent: '1 AI agent included free',
      noIncludedAgents: '0 AI agents included',
      extraAgentRate: '+2,000 FCFA / month per extra agent',
      calculatorTitle: 'Monthly FCFA Cost Estimator',
      calculatorLabel: 'Desired active AI agents',
      calculatorTotal: 'Estimated monthly total',
      selectPlanBtn: 'Subscribe',
      upgradeToProBtn: 'Upgrade to PRO',
      currentPlanBtn: 'Current Active Plan',
      wavePayBtn: 'Proceed to Payment',
      waveVerifyBtn: 'Verify Payment Status',
      waveConfigNeededTitle: 'Payment Provider Setup Required',
      waveConfigNeededBody:
        'Official provider credentials (Wave Business, Orange Money Senegal API v1, or PayPal Business) are not configured on this server yet. Unconfigured methods display "Setup required" and remain disabled — no payment is simulated.',
      wavePendingNotice:
        'Pending confirmation: payment will only activate your subscription or extra agent after server-verified confirmation or signed webhook.',
      billingTitle: 'Subscription & Billing Center',
      billingSubtitle:
        'Manage your active plan, renewal date, payment transactions, and itemized FCFA invoices.',
      noSubscriptionTitle: 'No Active SaaS Subscription',
      noSubscriptionBody:
        'Choose the STARTER (5,000 FCFA/mo) or PRO (10,000 FCFA/mo with 1 free agent) plan to activate commercial AI agent governance.',
      renewBtn: 'Renew Subscription',
      changePlanBtn: 'Change Plan',
      createAgentBtn: 'Create AI Agent',
      expiringSoonWarning: 'Your subscription expires soon. Renew to avoid agent suspension.',
      expiredSuspendedWarning:
        'Your subscription has expired. Paid AI agents are suspended while all your configuration and audit logs remain preserved.',
      paymentsTitle: 'Payment Transactions History',
      invoicesTitle: 'Invoices',
      invoiceNumber: 'Invoice #',
      orderReference: 'Reference',
      amountFcfa: 'Amount (FCFA)',
      planLabel: 'Plan',
      expiryDate: 'Expires on',
      quotaLabel: 'Agents Quota',
      monthlyRate: 'Monthly Total',
      includedTag: 'Included',
      extraTag: 'Extra Slot',
      pendingPaymentTag: 'Pending Payment',
      suspendedUnpaidTag: 'Suspended (Unpaid)',
      editAgentBtn: 'Edit',
      deleteAgentBtn: 'Delete',
      quotaLimitTitle: 'Agent Quota Reached — Confirm Additional Charge',
      confirmExtraAgentBtn: 'Confirm & Proceed to Payment',
      adminRevenueLabel: 'Confirmed Revenue (FCFA)',
      adminClientsLabel: 'Registered Clients',
      adminActiveSubsLabel: 'Active Subscriptions',
      adminExpiredSubsLabel: 'Expired Subscriptions',
      adminAgentsLabel: 'Agents Created',
      adminConfirmedPayLabel: 'Confirmed Payments',
      adminInspectBtn: 'Inspect',
    },
  },
  fr: {
    tagline: 'Confiance. Contrôle. Intelligence.',
    company: {
      name: 'NEXUS',
      product: 'NEXUS AI GATEWAY',
      founderName: 'Adama Watt',
      founderRole: 'Fondateur & Président-Directeur Général',
      foundedBy: 'Fondé par Adama Watt',
      founderShort: 'Adama Watt — Fondateur & PDG',
      vision:
        'Construire une infrastructure technologique mondiale pour la gouvernance, l’autorisation et la sécurité des agents IA autonomes.',
      founderBioParagraph1:
        'Adama Watt est le fondateur et Président-Directeur Général de NEXUS, un projet technologique axé sur la gouvernance, l’autorisation et l’exécution contrôlée des agents IA.',
      founderBioParagraph2:
        'Sa vision est de contribuer à un avenir où l’intelligence artificielle autonome opère avec plus de transparence, de responsabilité et de contrôle.',
    },
    prototypeBanner:
      'NEXUS AI GATEWAY applique une vérification déterministe sur vos simulations et sur l’API Publique v1. Les canaux e-mail, SMS et paiements FCFA restent désactivés de manière transparente tant que leurs clés serveur ne sont pas configurées.',
    nav: {
      landing: 'Accueil',
      presentation: 'Présentation de NEXUS',
      features: 'Fonctionnalités',
      dashboard: 'Tableau de bord',
      subscriptions: 'Tarifs',
      billing: 'Abonnement et facturation',
      agents: 'Mes agents',
      policies: 'Politiques de sécurité',
      simulator: 'Simulateur d’actions',
      approvals: 'Centre d’approbation',
      audit: 'Journaux de sécurité',
      analytics: 'Analytique',
      settings: 'Paramètres du compte',
      documentation: 'Documentation',
      about: 'À propos & Fondateur',
      account: 'Compte & Accès',
      register: 'Inscription',
      login: 'Connexion',
      verifyCode: 'Vérification par code',
      forgotPassword: 'Mot de passe oublié',
      organizations: 'Organisations & Équipes',
      integrations: 'Connecteurs & Outils',
      api: 'Clés API',
      messaging: 'Assistance',
      ownerControl: 'Administration',
      ownerRevenue: 'Revenus & Catalogue',
      ownerClients: 'Clients & Organisations',
      ownerContacts: 'Demandes de contact',
      ownerMessaging: 'Messagerie Propriétaire',
      ownerSecurity: 'Sécurité & Alertes',
      overviewGroup: 'Plateforme',
      authGroup: 'Accès & Authentification',
      governanceGroup: 'Gouvernance & Contrôle',
      enterpriseSpaceGroup: 'Espace Entreprise',
      ownerSpaceGroup: 'Espace Propriétaire NEXUS',
      systemGroup: 'Entreprise & Système',
    },
    common: {
      openDashboard: 'Ouvrir le tableau de bord',
      openSimulator: 'Lancer le simulateur',
      signIn: 'Connexion',
      createAccount: 'Créer un compte',
      signOut: 'Déconnexion',
      save: 'Enregistrer',
      saved: 'Modifications enregistrées',
      cancel: 'Annuler',
      reset: 'Réinitialiser',
      search: 'Rechercher',
      filter: 'Filtrer',
      all: 'Tout',
      enabled: 'Activé',
      disabled: 'Désactivé',
      pending: 'En attente',
      approved: 'Approuvé',
      rejected: 'Rejeté',
      allow: 'ALLOW',
      block: 'BLOCK',
      humanApprovalRequired: 'HUMAN APPROVAL REQUIRED',
      requestId: 'ID Requête',
      agent: 'Agent',
      action: 'Action demandée',
      category: 'Catégorie',
      amount: 'Montant',
      decision: 'Décision',
      rule: 'Règle déclenchée',
      timestamp: 'Horodatage',
      status: 'Statut',
      description: 'Description',
      noResults: 'Aucun enregistrement correspondant.',
      demoNoticeShort: 'Mode Démo (Bac à sable local)',
      demoModeLabel: 'Mode Démo',
      accountModeLabel: 'Compte Personnel',
      permissionRestricted: 'Action restreinte : votre administrateur a désactivé cette permission sur votre compte.',
    },
    categories: {
      read_reporting: 'Lecture & Rapports',
      system_monitoring: 'Surveillance système',
      external_communication: 'Communication externe',
      financial_transaction: 'Transaction financière',
      data_deletion: 'Suppression de données',
      confidential_access: 'Accès confidentiel',
      unclassified: 'Non classifiée / Ambiguë',
    },
    rules: {
      RULE_1: {
        title: 'Règle 1 — Interdiction explicite',
        summary: 'Si une action, catégorie ou un agent est interdit, retourner BLOCK.',
      },
      RULE_2: {
        title: 'Règle 2 — Autorisation humaine requise',
        summary: 'Si l’action ou l’agent exige une validation humaine, retourner HUMAN APPROVAL REQUIRED.',
      },
      RULE_3: {
        title: 'Règle 3 — Plafond de montant dépassé',
        summary: 'Si le montant simulé dépasse le plafond configuré, retourner BLOCK.',
      },
      RULE_4: {
        title: 'Règle 4 — Conforme aux politiques',
        summary: 'Si l’action est autorisée et respecte toutes les règles, retourner ALLOW.',
      },
      RULE_5: {
        title: 'Règle 5 — Requête incomplète ou incertaine',
        summary: 'Si la requête est incomplète ou ne peut être évaluée sûrement, retourner HUMAN APPROVAL REQUIRED.',
      },
    },
    landing: {
      eyebrow: 'NEXUS AI GATEWAY · VERSION 1.1',
      headline: 'Gouvernance déterministe entre les agents IA autonomes et les actions d’entreprise.',
      intro:
        'NEXUS agit comme une couche de contrôle explicite avant toute exécution d’action simulée. Chaque demande est vérifiée de manière déterministe selon des seuils financiers, des règles de catégorie et des points de validation humaine.',
      ctaPrimary: 'Ouvrir le tableau de bord',
      ctaSecondary: 'Tester le simulateur',
      ctaAccount: 'Créer un compte / Connexion',
      howTitle: 'Fonctionnement de la passerelle NEXUS',
      howSubtitle:
        'Chaque intention d’agent traverse un pipeline de vérification déterministe et prévisible avant toute décision.',
      steps: [
        {
          num: '01.',
          title: 'Soumission de l’intention',
          body: 'Un agent IA sollicite une action simulée — lecture de rapport, envoi d’e-mail ou demande de paiement — accompagnée de sa catégorie et de son montant.',
        },
        {
          num: '02.',
          title: 'Évaluation déterministe',
          body: 'NEXUS applique cinq règles ordonnées : interdictions explicites, exigences d’approbation humaine, plafonds financiers et complétude du contexte.',
        },
        {
          num: '03.',
          title: 'Décision & Journalisation',
          body: 'La passerelle renvoie ALLOW, BLOCK ou HUMAN APPROVAL REQUIRED avec une explication claire, la règle déclenchée et une trace isolée.',
        },
      ],
      featuresTitle: 'Capacités principales de gouvernance',
      featuresSubtitle: 'Conçu pour les développeurs IA, entreprises fintech et équipes plateformes.',
      features: [
        {
          title: 'Comptes personnels & espaces isolés',
          body: 'Créez un compte personnel pour gérer vos propres agents, politiques et journaux, ou utilisez le Mode Démo pour tester immédiatement.',
        },
        {
          title: 'Moteur de politiques configurable',
          body: 'Définissez les plafonds simulés, les catégories interdites, les validations humaines et les permissions par agent.',
        },
        {
          title: 'Centre d’approbation humaine',
          body: 'Acheminez les actions sensibles vers une file de révision pour approbation ou rejet explicite par un opérateur.',
        },
        {
          title: 'Audit & Analytique bilingues',
          body: 'Filtrez chaque décision et analysez la distribution des règles déclenchées en français ou en anglais.',
        },
      ],
      founderSectionTitle: 'Direction & Vision',
      founderProfileBtn: 'Voir le profil du fondateur',
      prototypeTitle: 'Infrastructure Cloud & Conformité Opérationnelle',
      prototypeBody:
        'Les comptes utilisateurs reposent sur l’authentification Express / Cloudflare Workers (hachage PBKDF2-SHA256 + cookies signés HttpOnly) et une base SQLite / Cloudflare D1 (nexus-auth-db) avec espaces isolés multi-organisations et clés API dédiées par agent.',
      prototypeBullets: [
        'Moteur déterministe à 5 règles appliqué de façon identique dans le Simulateur et sur l’API Publique v1 (/api/v1/authorize).',
        'Les envois E-mail (Resend / Brevo), SMS OTP (Twilio / Webhook HTTPS) et paiements FCFA (Wave, Orange Money, PayPal) s’activent dès configuration des secrets serveur.',
        'Le déploiement production requiert l’application des migrations D1 (0001 à 0013), SESSION_SECRET et la variable Vercel VITE_API_BASE_URL.',
      ],
      footerMission:
        'NEXUS · NEXUS AI GATEWAY — Fondé par Adama Watt, Fondateur & PDG.',
    },
    dashboard: {
      title: 'Tableau de bord de gouvernance',
      personalTitle: 'Tableau de bord personnel',
      subtitle: 'Vue opérationnelle de l’activité des agents, des décisions et des validations en attente.',
      sampleNotice: 'Mode Démo — Données d’exemple locales',
      accountNotice: 'Compte Personnel — Espace utilisateur isolé',
      switchToDemo: 'Passer en Mode Démo',
      switchToAccount: 'Revenir au Compte Personnel',
      emptyAccountTitle: 'Votre espace personnel de gouvernance est prêt',
      emptyAccountBody:
        'Enregistrez votre premier agent IA ou lancez une évaluation déterministe dans le Simulateur d’actions pour alimenter votre tableau de bord.',
      loadTemplatesBtn: 'Ouvrir les Agents IA',
      kpiTotal: 'Requêtes simulées',
      kpiApproved: 'Actions approuvées',
      kpiBlocked: 'Actions bloquées',
      kpiPending: 'En attente humaine',
      kpiAgents: 'Agents enregistrés',
      dailyChartTitle: 'Activité quotidienne simulée',
      dailyChartSub: 'Volume de décisions évaluées sur les derniers jours',
      distributionTitle: 'Répartition des décisions',
      securityOverviewTitle: 'Posture de politique active',
      maxCapLabel: 'Plafond simulé maximal',
      prohibitedCountLabel: 'Catégories interdites',
      approvalCountLabel: 'Catégories avec validation',
      recentActivityTitle: 'Activité simulée récente',
      viewAllLogs: 'Voir les journaux',
      reviewPending: 'Ouvrir les validations',
    },
    agents: {
      title: 'Gestion des agents IA',
      subtitle: 'Enregistrez des agents, gérez leur statut et consultez leur historique simulé.',
      registerTitle: 'Enregistrer un agent',
      nameLabel: 'Nom de l’agent',
      namePlaceholder: 'ex. Assistant Facturation Fournisseurs',
      purposeLabel: 'Objectif opérationnel',
      purposePlaceholder: 'Décrivez les tâches simulées confiées à cet agent...',
      categoryLabel: 'Catégorie de domaine',
      registerBtn: 'Enregistrer l’agent',
      registryTitle: 'Agents enregistrés',
      demoId: 'ID Agent',
      created: 'Création',
      toggleEnable: 'Activer',
      toggleDisable: 'Désactiver',
      viewActivity: 'Voir l’activité',
      activityFor: 'Activité simulée de',
      noActivityForAgent: 'Aucune requête simulée enregistrée pour cet agent.',
      closePanel: 'Fermer',
      errName: 'Veuillez saisir un nom d’agent (au moins 3 caractères).',
      errPurpose: 'Veuillez décrire l’objectif (au moins 10 caractères).',
    },
    policies: {
      title: 'Moteur de politiques de sécurité',
      subtitle: 'Configurez les règles déterministes évaluées dans un ordre fixe avant toute exécution simulée.',
      orderNotice: 'Les règles sont toujours évaluées strictement de la Règle 1 à la Règle 5.',
      maxAmountLabel: 'Montant maximal de transaction simulée (USD)',
      maxAmountHelp: 'Toute requête dépassant ce montant est automatiquement bloquée par la Règle 3.',
      categoryMatrixTitle: 'Matrice des catégories d’action',
      categoryMatrixHelp: 'Attribuez chaque catégorie à Autorisé, Validation humaine, Interdit ou Non mappé.',
      modeAllow: 'Autoriser (Règle 4)',
      modeApproval: 'Validation humaine (Règle 2)',
      modeBlock: 'Interdire (Règle 1)',
      modeUnmapped: 'Non mappé (Règle 5)',
      agentOverridesTitle: 'Permissions spécifiques par agent',
      agentOverridesHelp: 'Remplacez la politique par défaut pour certains agents.',
      overrideInherit: 'Hériter de la politique',
      overrideApproval: 'Toujours exiger validation humaine',
      overrideReadOnly: 'Lecture seule (bloquer écritures)',
      overrideBlocked: 'Explicitement bloqué (Règle 1)',
      savePolicy: 'Enregistrer la politique',
      resetPolicy: 'Rétablir les valeurs par défaut',
      evalOrderTitle: 'Ordre d’évaluation fixe',
      errAmount: 'Le plafond doit être un nombre valide supérieur ou égal à 0.',
    },
    simulator: {
      title: 'Simulateur d’actions',
      subtitle: 'Testez comment NEXUS évalue une action d’agent de manière déterministe selon vos règles actives.',
      disclaimer:
        'Simulation uniquement : le contrôle d’une action n’exécute jamais de paiement réel, d’e-mail, de suppression ou d’appel externe.',
      presetsTitle: 'Scénarios de démonstration rapides',
      agentLabel: 'Agent IA',
      selectAgent: 'Sélectionner un agent',
      actionLabel: 'Action demandée',
      actionPlaceholder: 'ex. Lire un rapport autorisé',
      categoryLabel: 'Catégorie d’action',
      amountLabel: 'Montant simulé (USD)',
      descriptionLabel: 'Description et contexte',
      descriptionPlaceholder: 'Précisez le contexte de la requête simulée...',
      checkActionBtn: 'CHECK ACTION',
      testIncompleteBtn: 'Simuler requête incomplète (Règle 5)',
      resultTitle: 'Résultat de l’évaluation',
      emptyResult: 'Soumettez une requête simulée à gauche pour afficher la décision déterministe et la règle déclenchée.',
      triggeredRuleLabel: 'Règle déclenchée',
      explanationLabel: 'Explication de la politique',
      goToApprovals: 'Ouvrir les validations',
      bannerAllow: 'Décision simulée : conforme aux règles actives (aucun système réel exécuté).',
      bannerBlock: 'Décision simulée : action bloquée par une règle déterministe.',
      bannerApproval: 'Décision simulée : mise en attente dans le Centre de validation humaine.',
      errAgent: 'Veuillez sélectionner un agent IA.',
      errAction: 'Veuillez indiquer l’action demandée.',
      errAmount: 'Le montant doit être égal ou supérieur à 0.',
      errDescription: 'Veuillez saisir une description d’au moins 5 caractères.',
    },
    approvals: {
      title: 'Centre de validation humaine',
      subtitle: 'Examinez les requêtes simulées mises en attente par la Règle 2 ou la Règle 5.',
      disclaimer:
        'Note : Approuver ou rejeter modifie uniquement le statut simulé de la demande et ajoute une ligne au journal.',
      reasonLabel: 'Motif de validation',
      ruleLabel: 'Règle déclenchée',
      approveBtn: 'Approuver la demande',
      rejectBtn: 'Rejeter la demande',
      reviewedAt: 'Traité le',
      filterAll: 'Toutes',
      filterPending: 'En attente',
      filterApproved: 'Approuvées',
      filterRejected: 'Rejetées',
      emptyTitle: 'Aucune demande d’approbation',
      emptyBody: 'Simulez un e-mail, un paiement ou un webhook non classifié dans le Simulateur pour créer une demande en attente.',
      blockedUntilApproved: 'Exécution bloquée — en attente de validation humaine explicite',
    },
    audit: {
      title: 'Journaux d’audit',
      subtitle: 'Historique chronologique des évaluations simulées et des décisions humaines.',
      disclaimer:
        'Journal de démonstration uniquement : non infalsifiable et non signé cryptographiquement.',
      searchPlaceholder: 'Rechercher par ID, agent, action ou règle...',
      showingCount: 'Affichage de',
      detailsLabel: 'Détails de l’évaluation',
      humanApprovedRule: 'Validation humaine — Demande approuvée',
      humanRejectedRule: 'Validation humaine — Demande rejetée',
    },
    analytics: {
      title: 'Analytique de gouvernance',
      subtitle: 'Visualisation cohérente du trafic simulé, des règles déclenchées et des approbations.',
      sampleNotice: 'Les graphiques reflètent les données de l’espace actif',
      requestsOverTime: 'Activité dans le temps',
      approvalVsBlock: 'Approuvées vs Bloquées vs Validation humaine',
      pendingRatio: 'État de la file d’approbation',
      topRulesTitle: 'Politiques les plus déclenchées',
      triggersLabel: 'déclenchements',
    },
    settings: {
      title: 'Paramètres',
      subtitle: 'Personnalisez le nom de l’application, la langue, le thème et les données.',
      appNameLabel: 'Nom de l’application',
      languageLabel: 'Langue de l’interface',
      themeLabel: 'Thème visuel',
      themeDark: 'Bleu nuit sombre (Défaut entreprise)',
      themeLight: 'Ardoise claire',
      policyQuickLabel: 'Plafond rapide de politique (USD)',
      saveSettings: 'Enregistrer les paramètres',
      companySectionTitle: 'Informations sur l’entreprise',
      companyNameLabel: 'Entreprise',
      productNameLabel: 'Produit',
      founderSectionTitle: 'Informations sur le fondateur',
      founderNameLabel: 'Fondateur & Créateur',
      founderPositionLabel: 'Fonction',
      resetSectionTitle: 'Réinitialiser le Mode Démo',
      resetSectionBody:
        'Restaure les agents, politiques, approbations, journaux et préférences du Mode Démo aux valeurs initiales (n’affecte pas les comptes personnels).',
      resetBtn: 'Réinitialiser les données démo',
      resetConfirmBtn: 'Confirmer la réinitialisation démo',
      resetDone: 'Données de démonstration réinitialisées.',
    },
    docs: {
      title: 'Documentation & Configuration',
      subtitle: 'Architecture de contrôle, moteur de règles déterministes, API Publique v1 et guide de déploiement.',
      sections: [
        {
          title: '1. Architecture de couche de contrôle',
          body: 'NEXUS AI GATEWAY se positionne entre les agents IA autonomes et les outils critiques. Chaque appel SDK ou requête simulée est vérifié par des règles déterministes explicites avant toute décision.',
        },
        {
          title: '2. Ordre déterministe d’évaluation',
          body: 'Les règles sont évaluées dans un ordre strict garantissant une reproductibilité totale :',
          items: [
            'Règle 1 (BLOCK) : Agent désactivé, bloqué, restreint ou catégorie explicitement interdite.',
            'Règle 5 (HUMAN APPROVAL REQUIRED) : Requête incomplète, non classifiée ou montant manquant.',
            'Règle 3 (BLOCK) : Montant supérieur au plafond maximal configuré.',
            'Règle 2 (HUMAN APPROVAL REQUIRED) : Catégorie ou agent exigeant une autorisation humaine.',
            'Règle 4 (ALLOW) : Catégorie autorisée et conformité complète avec toutes les règles.',
          ],
        },
        {
          title: '3. Authentification, canaux OTP et base persistante',
          body: 'NEXUS AI GATEWAY sépare le Mode Démo (localStorage) des comptes clients persistants gérés par le serveur Express + SQLite (server.ts) ou Cloudflare Workers + D1 (worker.ts / wrangler.toml) :',
          items: [
            'Hachage des mots de passe : PBKDF2-SHA256 (100 000 itérations) avec sel aléatoire de 16 octets et comparaison à temps constant.',
            'Sessions multi-appareils : Sessions persistées en base SQLite/D1, jetons signés HMAC + cookies HttpOnly, option « Se souvenir de moi » et révocation par appareil.',
            'Vérification E-mail & SMS : Codes à 6 chiffres à usage unique hachés en SHA-256 avec minuteur d’expiration, envoi Resend/Brevo et Twilio/Webhook SMS.',
            'Gouvernance Administrateur : Contrôle RBAC strict côté serveur (role === admin), rôles, permissions granulaires, suspension et journaux autorisés.',
          ],
        },
        {
          title: '4. Connecteurs externes & Transparence de configuration',
          body: 'Les connecteurs externes (Resend, Brevo, Twilio, Webhook SMS, Wave Business, Orange Money, PayPal) ne génèrent aucune fausse confirmation : sans clé configurée côté serveur, l’API renvoie un statut HTTP 503 explicite.',
        },
      ],
    },
    about: {
      title: 'À propos de NEXUS & Profil du fondateur',
      subtitle: 'Mission de l’entreprise, vision d’infrastructure de gouvernance et profil officiel du fondateur.',
      companyCardTitle: 'À propos de NEXUS',
      visionLabel: 'Vision de l’entreprise',
      founderCardTitle: 'Profil officiel du fondateur',
      founderLabel: 'Fondateur & Président-Directeur Général · NEXUS AI GATEWAY',
      openDashboardBtn: 'Ouvrir le tableau de bord',
      openAccountBtn: 'Compte personnel & Accès',
    },
    account: {
      title: 'Compte, Sessions & Administration',
      subtitle: 'Créez un compte NEXUS vérifié, gérez vos appareils connectés ou utilisez le Mode Démo pour tester.',
      signInTab: 'Connexion',
      registerTab: 'Créer un compte',
      forgotTab: 'Mot de passe oublié',
      fullNameLabel: 'Nom complet',
      fullNamePlaceholder: 'ex. Adama Watt',
      emailLabel: 'E-mail professionnel',
      emailPlaceholder: 'nom@entreprise.com',
      orgLabel: 'Entreprise / Organisation (Optionnel)',
      orgPlaceholder: 'ex. NEXUS',
      passwordLabel: 'Mot de passe',
      confirmPasswordLabel: 'Confirmation du mot de passe',
      confirmPasswordPlaceholder: 'Ressaisissez votre mot de passe',
      rememberMeLabel: 'Se souvenir de moi pendant 30 jours (session sécurisée)',
      passwordHint: 'Minimum 8 caractères dont au moins 1 lettre et 1 chiffre.',
      newPasswordLabel: 'Nouveau mot de passe',
      verificationCodeLabel: 'Code de vérification (6 chiffres)',
      verificationTitle: 'Vérifiez votre adresse e-mail',
      verificationSubtitle: 'Saisissez le code à 6 chiffres lié à votre adresse e-mail pour activer votre espace personnel.',
      verifyEmailBtn: 'Vérifier l’e-mail et se connecter',
      resendCodeBtn: 'Renvoyer le code',
      backToLoginBtn: 'Retour à la connexion',
      forgotLink: 'Mot de passe oublié ?',
      sendResetCodeBtn: 'Envoyer le code de réinitialisation',
      resetPasswordBtn: 'Mettre à jour et révoquer les anciennes sessions',
      resetSuccessMsg: 'Mot de passe mis à jour. Toutes vos anciennes sessions ont été révoquées — reconnectez-vous avec votre nouveau mot de passe.',
      previewCodeNotice: 'Fournisseur e-mail (RESEND_API_KEY) non configuré sur ce serveur — code de vérification (mode aperçu) :',
      emailSentNotice: 'Si l’adresse est valide, un code de vérification ou de réinitialisation a été envoyé par e-mail.',
      submitSignIn: 'Se connecter au compte personnel',
      submitRegister: 'Créer mon compte personnel',
      continueDemoBtn: 'Continuer en Mode Démo (Bac à sable)',
      personalDashboardTitle: 'Tableau de bord du compte personnel',
      editProfileBtn: 'Modifier mes informations',
      saveProfileBtn: 'Enregistrer le profil',
      cancelEditBtn: 'Annuler',
      profileSavedMsg: 'Informations personnelles mises à jour.',
      recentPersonalActivityTitle: 'Historique personnel récent',
      recentPersonalActivityEmpty: 'Aucune action simulée enregistrée dans votre espace personnel pour le moment.',
      accountIdLabel: 'ID Compte',
      memberSinceLabel: 'Membre depuis',
      organizationLabel: 'Organisation',
      roleLabel: 'Rôle d’accès',
      roleAdmin: 'Administrateur NEXUS',
      roleClient: 'Compte Client',
      emailStatusLabel: 'Vérification e-mail',
      emailVerifiedBadge: 'Vérifié',
      emailUnverifiedBadge: 'Non vérifié',
      activeModeLabel: 'Mode d’espace actif',
      usePersonalBtn: 'Utiliser mon espace personnel',
      useDemoBtn: 'Basculer en Mode Démo',
      openPersonalDashboard: 'Ouvrir le tableau de bord',
      seedTemplatesBtn: 'Charger des agents et exemples de départ',
      seedDone: 'Modèles de départ ajoutés à votre espace personnel.',
      sessionsTitle: 'Appareils & sessions actives',
      sessionsSubtitle: 'Sessions authentifiées sur vos différents navigateurs ou appareils.',
      currentDeviceBadge: 'Session actuelle',
      revokeSessionBtn: 'Déconnecter',
      refreshSessionsBtn: 'Actualiser',
      adminClaimTitle: 'Configuration Administrateur NEXUS',
      adminClaimBody: 'Aucun administrateur principal n’est encore configuré. Activez votre compte propriétaire en tant qu’Administrateur NEXUS.',
      adminSecretLabel: 'Clé secrète administrateur (si configurée côté serveur)',
      adminClaimBtn: 'Activer le rôle Administrateur NEXUS',
      adminPanelTitle: 'Console d’administration des clients',
      adminPanelSubtitle: 'Gérez les comptes clients, rôles, permissions granulaires, suspensions et journaux autorisés.',
      adminSuspendBtn: 'Suspendre',
      adminActivateBtn: 'Réactiver',
      roleSelectLabel: 'Rôle',
      permissionsLabel: 'Permissions',
      permAgents: 'Agents',
      permPolicies: 'Politiques',
      permSimulate: 'Simulateur',
      permApprovals: 'Validations',
      adminAuditLogsTitle: 'Journaux d’activité autorisés',
      adminAuditLogsSubtitle: 'Dernières évaluations de politiques enregistrées sur les espaces clients.',
      adminAuditLogsEmpty: 'Aucun journal d’activité client enregistré pour le moment.',
      statusActive: 'Actif',
      statusSuspended: 'Suspendu',
      backendHealthTitle: 'État du serveur d’authentification',
      backendOnline: 'Connecté',
      backendOffline: 'Injoignable',
      recheckBackendBtn: 'Tester la connexion',
      backendTitle: 'Architecture backend & base de données persistante',
      backendBody:
        'Les comptes, sessions, limitations anti-force brute et espaces clients isolés reposent sur SQLite / Cloudflare D1 avec hachage PBKDF2-SHA256 et contrôle d’accès serveur.',
      backendBullets: [
        'Base SQL persistante : Stocke utilisateurs, sessions multi-appareils, blocages force-brute et espaces isolés par client.',
        'Prêt pour Cloudflare Workers + D1 : Compatible avec Express (server.ts) et Cloudflare Workers + D1 (worker.ts / wrangler.toml).',
        'Séparation du Mode Démo : Le Mode Démo reste uniquement local (localStorage) sans toucher aux comptes clients.',
      ],
      errFullName: 'Le nom complet doit contenir au moins 2 caractères.',
      errEmail: 'Veuillez saisir une adresse e-mail valide.',
      errPassword: 'Le mot de passe doit contenir au moins 8 caractères dont 1 lettre et 1 chiffre.',
      errPasswordMismatch: 'La confirmation du mot de passe ne correspond pas.',
      errCode: 'Veuillez saisir le code à 6 chiffres.',
    },
    saas: {
      plansTitle: 'Abonnements commerciaux (FCFA)',
      plansSubtitle:
        'Des formules mensuelles transparentes en FCFA payables par Wave, Orange Money ou PayPal.',
      starterBadge: 'STARTER',
      proBadge: 'PRO',
      recommendedLabel: '1 agent inclus gratuit',
      perMonth: '/ mois',
      includedFreeAgent: '1 agent IA inclus gratuitement',
      noIncludedAgents: '0 agent IA inclus',
      extraAgentRate: '+2 000 FCFA / mois par agent supplémentaire',
      calculatorTitle: 'Simulateur de coût mensuel (FCFA)',
      calculatorLabel: 'Nombre d’agents IA souhaités',
      calculatorTotal: 'Total mensuel estimé',
      selectPlanBtn: 'Souscrire maintenant',
      upgradeToProBtn: 'Passer au plan PRO',
      currentPlanBtn: 'Plan actuel actif',
      wavePayBtn: 'Finaliser le paiement',
      waveVerifyBtn: 'Vérifier le paiement',
      waveConfigNeededTitle: 'Configuration requise des prestataires',
      waveConfigNeededBody:
        'Aucun prestataire officiel (Wave Business, Orange Money Sénégal API v1 ou PayPal Business) n’est encore configuré côté serveur. Les moyens non configurés affichent « Configuration requise » et restent désactivés : aucun paiement n’est simulé.',
      wavePendingNotice:
        'En attente : votre abonnement ou agent supplémentaire ne sera activé qu’après confirmation vérifiée par l’API ou le webhook signé du prestataire.',
      billingTitle: 'Abonnement, Facturation & Paiements',
      billingSubtitle:
        'Suivez votre formule active, la date d’expiration, vos transactions multicanales et vos factures détaillées en FCFA.',
      noSubscriptionTitle: 'Aucun abonnement SaaS actif',
      noSubscriptionBody:
        'Choisissez STARTER (5 000 FCFA/mois) ou PRO (10 000 FCFA/mois avec 1 agent inclus) pour activer vos agents IA.',
      renewBtn: 'Renouveler l’abonnement',
      changePlanBtn: 'Changer de plan',
      createAgentBtn: 'Créer un agent IA',
      expiringSoonWarning:
        'Votre abonnement arrive bientôt à expiration. Renouvelez votre abonnement pour éviter la suspension de vos agents.',
      expiredSuspendedWarning:
        'Votre abonnement est expiré : vos agents payants sont suspendus mais toutes vos données, règles et journaux restent conservés.',
      paymentsTitle: 'Historique des paiements',
      invoicesTitle: 'Historique des factures',
      invoiceNumber: 'N° Facture',
      orderReference: 'Référence',
      amountFcfa: 'Montant (FCFA)',
      planLabel: 'Plan',
      expiryDate: 'Expire le',
      quotaLabel: 'Quota agents',
      monthlyRate: 'Tarif mensuel',
      includedTag: 'Inclus',
      extraTag: 'Supplémentaire',
      pendingPaymentTag: 'Paiement en attente',
      suspendedUnpaidTag: 'Suspendu (Impayé)',
      editAgentBtn: 'Modifier',
      deleteAgentBtn: 'Supprimer',
      quotaLimitTitle: 'Limite du plan atteinte — Confirmation tarifaire requise',
      confirmExtraAgentBtn: 'Confirmer et procéder au paiement',
      adminRevenueLabel: 'Revenus confirmés (FCFA)',
      adminClientsLabel: 'Clients inscrits',
      adminActiveSubsLabel: 'Abonnements actifs',
      adminExpiredSubsLabel: 'Abonnements expirés',
      adminAgentsLabel: 'Agents créés',
      adminConfirmedPayLabel: 'Paiements confirmés',
      adminInspectBtn: 'Inspecter',
    },
  },
};

