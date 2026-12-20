export type MfLang = 'fr' | 'en' | 'es' | 'ar' | 'pt';
export type MfCurrency = 'XOF' | 'EUR' | 'USD' | 'GBP';

export const MF_LANGUAGES: Array<{ code: MfLang; label: string; dir: 'ltr' | 'rtl' }> = [
  { code: 'fr', label: 'Français', dir: 'ltr' },
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'es', label: 'Español', dir: 'ltr' },
  { code: 'ar', label: 'العربية', dir: 'rtl' },
  { code: 'pt', label: 'Português', dir: 'ltr' },
];

export const MF_CURRENCIES: Array<{ code: MfCurrency; symbol: string; rateFromXof: number; label: string }> = [
  { code: 'XOF', symbol: 'FCFA', rateFromXof: 1, label: 'Franc CFA (XOF)' },
  { code: 'EUR', symbol: '€', rateFromXof: 1 / 655.957, label: 'Euro (EUR)' },
  { code: 'USD', symbol: '$', rateFromXof: 1 / 605, label: 'US Dollar (USD)' },
  { code: 'GBP', symbol: '£', rateFromXof: 1 / 765, label: 'British Pound (GBP)' },
];

export function formatMoney(amountFcfa: number, currency: MfCurrency = 'XOF', lang: MfLang = 'fr'): string {
  const meta = MF_CURRENCIES.find((c) => c.code === currency) || MF_CURRENCIES[0];
  const converted = (Number(amountFcfa) || 0) * meta.rateFromXof;
  const locale = lang === 'fr' ? 'fr-FR' : lang === 'es' ? 'es-ES' : lang === 'ar' ? 'ar-SA' : lang === 'pt' ? 'pt-PT' : 'en-US';
  if (currency === 'XOF') {
    return `${Math.round(converted).toLocaleString(locale)} FCFA`;
  }
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(converted);
}

export function formatDateShort(iso: string | null | undefined, lang: MfLang = 'fr'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const locale = lang === 'fr' ? 'fr-FR' : lang === 'es' ? 'es-ES' : lang === 'ar' ? 'ar-SA' : lang === 'pt' ? 'pt-PT' : 'en-US';
  return d.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
}

export const MF_COPY: Record<MfLang, Record<string, string>> = {
  fr: {
    nav_services: 'Services',
    nav_missions: 'Missions',
    nav_shop: 'Boutique',
    nav_how: 'Fonctionnement',
    nav_faq: 'FAQ',
    nav_login: 'Se connecter',
    nav_register: 'Créer un compte',
    nav_dashboard: 'Mon espace',
    hero_badge: 'Plateforme SaaS Internationale',
    hero_title: 'Transformez vos compétences en opportunités et en revenus mondiaux.',
    hero_sub:
      'Commandez des services professionnels, publiez ou réalisez des missions financées, et vendez vos produits numériques en toute sécurité avec PayPal, Wave et Orange Money.',
    hero_cta_primary: 'Créer un compte gratuit',
    hero_cta_secondary: 'Explorer les services',
    workspace_client: 'Espace Client',
    workspace_seller: 'Espace Vendeur',
    workspace_admin: 'Administration',
    ai_assistant: 'Assistant IA',
    logout: 'Déconnexion',
    theme_dark: 'Sombre',
    theme_light: 'Clair',
    theme_auto: 'Auto',
    copyright: '© 2026 MONEYFLOW GLOBAL — Créé par Adama Watt. Tous droits réservés.',
    create_order: 'Créer une commande',
    add_service: 'Ajouter un service',
    publish_mission: 'Publier une mission',
    empty_services: 'Aucun service publié pour le moment.',
    empty_missions: 'Aucune mission ouverte pour le moment.',
    empty_products: 'Aucun produit numérique disponible pour le moment.',
    empty_orders: 'Aucune commande enregistrée.',
  },
  en: {
    nav_services: 'Services',
    nav_missions: 'Missions',
    nav_shop: 'Digital Shop',
    nav_how: 'How it works',
    nav_faq: 'FAQ',
    nav_login: 'Sign in',
    nav_register: 'Create account',
    nav_dashboard: 'Workspace',
    hero_badge: 'International SaaS Platform',
    hero_title: 'Turn your skills into global opportunities and real income.',
    hero_sub:
      'Order professional services, publish or complete funded missions, and sell digital products securely with PayPal, Wave, and Orange Money.',
    hero_cta_primary: 'Create free account',
    hero_cta_secondary: 'Explore services',
    workspace_client: 'Client Workspace',
    workspace_seller: 'Seller Workspace',
    workspace_admin: 'Admin Console',
    ai_assistant: 'AI Assistant',
    logout: 'Sign out',
    theme_dark: 'Dark',
    theme_light: 'Light',
    theme_auto: 'Auto',
    copyright: '© 2026 MONEYFLOW GLOBAL — Created by Adama Watt. All rights reserved.',
    create_order: 'Create order',
    add_service: 'Add a service',
    publish_mission: 'Publish mission',
    empty_services: 'No services published yet.',
    empty_missions: 'No open missions yet.',
    empty_products: 'No digital products available yet.',
    empty_orders: 'No orders recorded yet.',
  },
  es: {
    nav_services: 'Servicios',
    nav_missions: 'Misiones',
    nav_shop: 'Tienda',
    nav_how: 'Cómo funciona',
    nav_faq: 'FAQ',
    nav_login: 'Iniciar sesión',
    nav_register: 'Crear cuenta',
    nav_dashboard: 'Mi espacio',
    hero_badge: 'Plataforma SaaS Internacional',
    hero_title: 'Convierte tus habilidades en oportunidades e ingresos globales.',
    hero_sub:
      'Contrata servicios profesionales, publica o realiza misiones y vende productos digitales con PayPal, Wave y Orange Money.',
    hero_cta_primary: 'Crear cuenta gratis',
    hero_cta_secondary: 'Explorar servicios',
    workspace_client: 'Espacio Cliente',
    workspace_seller: 'Espacio Vendedor',
    workspace_admin: 'Administración',
    ai_assistant: 'Asistente IA',
    logout: 'Cerrar sesión',
    theme_dark: 'Oscuro',
    theme_light: 'Claro',
    theme_auto: 'Auto',
    copyright: '© 2026 MONEYFLOW GLOBAL — Creado por Adama Watt. Todos los derechos reservados.',
    create_order: 'Crear pedido',
    add_service: 'Añadir servicio',
    publish_mission: 'Publicar misión',
    empty_services: 'Aún no hay servicios publicados.',
    empty_missions: 'Aún no hay misiones abiertas.',
    empty_products: 'Aún no hay productos digitales.',
    empty_orders: 'No hay pedidos registrados.',
  },
  ar: {
    nav_services: 'الخدمات',
    nav_missions: 'المهام',
    nav_shop: 'المتجر الرقمي',
    nav_how: 'كيف تعمل المنصة',
    nav_faq: 'الأسئلة الشائعة',
    nav_login: 'تسجيل الدخول',
    nav_register: 'إنشاء حساب',
    nav_dashboard: 'مساحتي',
    hero_badge: 'منصة SaaS دولية',
    hero_title: 'حوّل مهاراتك إلى فرص عالمية ودخل حقيقي.',
    hero_sub:
      'اطلب خدمات احترافية، وانشر أو نفّذ مهام مهنية، وبع منتجاتك الرقمية بأمان عبر PayPal وWave وOrange Money.',
    hero_cta_primary: 'إنشاء حساب مجاني',
    hero_cta_secondary: 'استكشاف الخدمات',
    workspace_client: 'مساحة العميل',
    workspace_seller: 'مساحة البائع',
    workspace_admin: 'الإدارة',
    ai_assistant: 'المساعد الذكي',
    logout: 'تسجيل الخروج',
    theme_dark: 'داكن',
    theme_light: 'فاتح',
    theme_auto: 'تلقائي',
    copyright: '© 2026 MONEYFLOW GLOBAL — من إنشاء Adama Watt. جميع الحقوق محفوظة.',
    create_order: 'إنشاء طلب',
    add_service: 'إضافة خدمة',
    publish_mission: 'نشر مهمة',
    empty_services: 'لا توجد خدمات منشورة بعد.',
    empty_missions: 'لا توجد مهام مفتوحة حالياً.',
    empty_products: 'لا توجد منتجات رقمية بعد.',
    empty_orders: 'لا توجد طلبات مسجلة.',
  },
  pt: {
    nav_services: 'Serviços',
    nav_missions: 'Missões',
    nav_shop: 'Loja Digital',
    nav_how: 'Como funciona',
    nav_faq: 'FAQ',
    nav_login: 'Entrar',
    nav_register: 'Criar conta',
    nav_dashboard: 'Meu espaço',
    hero_badge: 'Plataforma SaaS Internacional',
    hero_title: 'Transforme suas habilidades em oportunidades e renda global.',
    hero_sub:
      'Contrate serviços profissionais, publique ou realize missões e venda produtos digitais com segurança via PayPal, Wave e Orange Money.',
    hero_cta_primary: 'Criar conta grátis',
    hero_cta_secondary: 'Explorar serviços',
    workspace_client: 'Área do Cliente',
    workspace_seller: 'Área do Vendedor',
    workspace_admin: 'Administração',
    ai_assistant: 'Assistente IA',
    logout: 'Sair',
    theme_dark: 'Escuro',
    theme_light: 'Claro',
    theme_auto: 'Auto',
    copyright: '© 2026 MONEYFLOW GLOBAL — Criado por Adama Watt. Todos os direitos reservados.',
    create_order: 'Criar pedido',
    add_service: 'Adicionar serviço',
    publish_mission: 'Publicar missão',
    empty_services: 'Nenhum serviço publicado ainda.',
    empty_missions: 'Nenhuma missão aberta no momento.',
    empty_products: 'Nenhum produto digital disponível ainda.',
    empty_orders: 'Nenhum pedido registrado.',
  },
};

export const MF_CATEGORIES_LIST = [
  'Graphisme',
  'Programmation',
  'Développement web',
  'Traduction',
  'Rédaction',
  'Marketing digital',
  'Montage vidéo',
  'Assistance virtuelle',
  'Éducation',
  'Conseil',
  'Comptabilité',
  'Photographie',
  'Autres services professionnels',
] as const;

export const MF_ORDER_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending_payment: { label: 'En attente de paiement', color: 'text-amber-600 dark:text-amber-300' },
  in_progress: { label: 'En cours', color: 'text-sky-600 dark:text-sky-300' },
  delivered: { label: 'Livré — à valider', color: 'text-purple-600 dark:text-purple-300' },
  completed: { label: 'Terminé', color: 'text-emerald-600 dark:text-[#16C7B2]' },
  cancelled: { label: 'Annulé', color: 'text-slate-500 dark:text-slate-400' },
  disputed: { label: 'Litige', color: 'text-rose-600 dark:text-rose-300' },
  refunded: { label: 'Remboursé', color: 'text-slate-500 dark:text-slate-300' },
};
