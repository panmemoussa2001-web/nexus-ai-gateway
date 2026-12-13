import type { Language } from '../types/nexus';

// Kept strictly in React/JS memory (never stored in localStorage or sessionStorage)
let inMemorySessionToken: string | null = null;

export function setInMemorySessionToken(token: string | null): void {
  inMemorySessionToken = token && token.trim() ? token.trim() : null;
}

export function getInMemorySessionToken(): string | null {
  return inMemorySessionToken;
}

export function getApiBaseUrl(): string {
  const configured = (import.meta.env?.VITE_API_BASE_URL ?? '').trim();
  if (!configured) return '';
  return configured.replace(/\/+$/, '');
}

export function resolveApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return `${base}${normalizedPath}`;
}

export interface ApiResponse<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  code?: string;
}

export interface BackendHealthStatus {
  ok: boolean;
  service?: string;
  database?: string;
  schemaVerified?: boolean;
  tablesVerified?: number;
  enterpriseSchemaReady?: boolean;
  enterpriseTablesVerified?: number;
  enterpriseTablesTotal?: number;
  missingEnterpriseTables?: string[];
  missingOptionalTables?: string[];
  missingOptionalColumns?: string[];
  emailProvider?: string;
  emailConfigured?: boolean;
  smsProvider?: string;
  smsConfigured?: boolean;
  waveConfigured?: boolean;
  anyPaymentProviderConfigured?: boolean;
  hasAdmin?: boolean;
  error?: string;
  code?: string;
  httpStatus?: number;
  targetUrl: string;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { lang?: Language } = {}
): Promise<ApiResponse<T>> {
  const { lang = 'fr', headers: customHeaders, ...rest } = options;
  const targetUrl = resolveApiUrl(path);
  const headers = new Headers(customHeaders);
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (rest.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
  }

  let response: Response;
  try {
    response = await fetch(targetUrl, {
      ...rest,
      headers,
      credentials: 'include',
    });
  } catch (err) {
    const originHint = targetUrl.startsWith('http')
      ? targetUrl
      : typeof window !== 'undefined'
        ? `${window.location.origin}${targetUrl}`
        : targetUrl;

    const detail = err instanceof Error ? err.message : 'Erreur réseau inconnue';
    const message =
      lang === 'fr'
        ? `Échec de connexion réseau vers ${originHint} (${detail}). Causes probables : serveur backend arrêté, domaine bloqué par CORS ou URL VITE_API_BASE_URL incorrecte.`
        : `Network connection failed to ${originHint} (${detail}). Likely causes: backend server offline, CORS origin mismatch, or invalid VITE_API_BASE_URL.`;
    return {
      ok: false,
      status: 0,
      error: message,
      code: 'NETWORK_OR_CORS_ERROR',
    };
  }

  const contentType = response.headers.get('content-type') || '';
  const rawText = await response.text();

  if (
    contentType.includes('text/html') ||
    rawText.trimStart().toLowerCase().startsWith('<!doctype') ||
    rawText.trimStart().toLowerCase().startsWith('<html')
  ) {
    const message =
      lang === 'fr'
        ? `Le serveur à l’adresse ${targetUrl} a renvoyé une page HTML (HTTP ${response.status}) au lieu d’une réponse API JSON. Sur Cloudflare Workers, vérifiez worker.ts (run_worker_first = ["/api/*"]), le binding D1 DB et les migrations SQL.`
        : `Server at ${targetUrl} returned HTML (HTTP ${response.status}) instead of JSON API data. On Cloudflare Workers, verify worker.ts (run_worker_first = ["/api/*"]), D1 DB binding, and SQL migrations.`;
    return {
      ok: false,
      status: response.status,
      error: message,
      code: 'NON_JSON_HTML_RESPONSE',
    };
  }

  let parsed: (T & { error?: string; code?: string }) | null = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText) as T & { error?: string; code?: string };
    } catch {
      return {
        ok: false,
        status: response.status,
        error:
          lang === 'fr'
            ? `Réponse invalide du serveur d’authentification (HTTP ${response.status}, format non-JSON).`
            : `Invalid non-JSON response from authentication server (HTTP ${response.status}).`,
        code: 'INVALID_JSON_RESPONSE',
      };
    }
  }

  if (!response.ok) {
    const fallbackHttp =
      lang === 'fr'
        ? `Erreur du serveur d’authentification (HTTP ${response.status}).`
        : `Authentication server error (HTTP ${response.status}).`;
    return {
      ok: false,
      status: response.status,
      data: parsed ?? undefined,
      error: parsed?.error || fallbackHttp,
      code: parsed?.code,
    };
  }

  return {
    ok: true,
    status: response.status,
    data: (parsed ?? {}) as T,
  };
}

export async function checkBackendHealth(lang: Language = 'fr'): Promise<BackendHealthStatus> {
  const targetUrl = resolveApiUrl('/api/health');
  const res = await apiRequest<{
    ok?: boolean;
    service?: string;
    database?: string;
    schemaVerified?: boolean;
    tablesVerified?: number;
    enterpriseSchemaReady?: boolean;
    enterpriseTablesVerified?: number;
    enterpriseTablesTotal?: number;
    missingEnterpriseTables?: string[];
    missingOptionalTables?: string[];
    missingOptionalColumns?: string[];
    emailProvider?: string;
    emailConfigured?: boolean;
    smsProvider?: string;
    smsConfigured?: boolean;
    waveConfigured?: boolean;
    anyPaymentProviderConfigured?: boolean;
    hasAdmin?: boolean;
  }>('/api/health', { method: 'GET', lang });

  if (!res.ok || !res.data?.ok) {
    return {
      ok: false,
      error: res.error,
      code: res.code,
      httpStatus: res.status,
      targetUrl,
    };
  }

  return {
    ok: true,
    service: res.data.service,
    database: res.data.database,
    schemaVerified: res.data.schemaVerified,
    tablesVerified: res.data.tablesVerified,
    enterpriseSchemaReady: res.data.enterpriseSchemaReady,
    enterpriseTablesVerified: res.data.enterpriseTablesVerified,
    enterpriseTablesTotal: res.data.enterpriseTablesTotal,
    missingEnterpriseTables: res.data.missingEnterpriseTables,
    missingOptionalTables: res.data.missingOptionalTables,
    missingOptionalColumns: res.data.missingOptionalColumns,
    emailProvider: res.data.emailProvider,
    emailConfigured: res.data.emailConfigured,
    smsProvider: res.data.smsProvider,
    smsConfigured: res.data.smsConfigured,
    waveConfigured: res.data.waveConfigured,
    anyPaymentProviderConfigured: res.data.anyPaymentProviderConfigured,
    hasAdmin: res.data.hasAdmin,
    targetUrl,
  };
}

export async function downloadAuthenticatedCsv(path: string, filename: string): Promise<boolean> {
  const targetUrl = resolveApiUrl(path);
  const headers = new Headers({ 'X-Requested-With': 'XMLHttpRequest' });
  if (inMemorySessionToken) {
    headers.set('Authorization', `Bearer ${inMemorySessionToken}`);
  }
  const response = await fetch(targetUrl, {
    method: 'GET',
    headers,
    credentials: 'include',
  });
  if (!response.ok) return false;
  const csvText = await response.text();
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return true;
}

