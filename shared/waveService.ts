import type { WaveReadiness } from '../src/types/nexus';

export interface WaveEnvConfig {
  WAVE_API_KEY?: string;
  WAVE_WEBHOOK_SECRET?: string;
  APP_URL?: string;
}

export interface WaveCheckoutSessionRequest {
  amountFcfa: number;
  currency: 'XOF';
  clientReference: string;
  successUrl: string;
  errorUrl: string;
}

export interface WaveCheckoutSessionResponse {
  id: string;
  wave_launch_url: string;
  checkout_status: 'open' | 'complete' | 'expired';
  payment_status: 'processing' | 'cancelled' | 'succeeded' | string;
  amount: string;
  currency: string;
  client_reference?: string;
  when_created?: string;
  when_completed?: string;
  when_expires?: string;
  last_payment_error?: { code?: string; message?: string } | null;
}

export interface WaveWebhookEvent {
  id: string;
  type: string;
  data?: {
    id?: string;
    amount?: string | number;
    currency?: string;
    checkout_status?: string;
    payment_status?: string;
    client_reference?: string;
    last_payment_error?: { code?: string; message?: string } | null;
  };
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const WAVE_API_BASE = 'https://api.wave.com/v1';

export function getWaveReadiness(env: WaveEnvConfig, originBase?: string): WaveReadiness {
  const apiKeyPresent = Boolean(env.WAVE_API_KEY && env.WAVE_API_KEY.trim().length > 0);
  const webhookSecretPresent = Boolean(
    env.WAVE_WEBHOOK_SECRET && env.WAVE_WEBHOOK_SECRET.trim().length > 0
  );
  const appUrlPresent = Boolean((env.APP_URL && env.APP_URL.trim().length > 0) || originBase);

  const missingKeys: string[] = [];
  if (!apiKeyPresent) missingKeys.push('WAVE_API_KEY');
  if (!webhookSecretPresent) missingKeys.push('WAVE_WEBHOOK_SECRET');
  if (!env.APP_URL || !env.APP_URL.trim()) missingKeys.push('APP_URL');

  const resolvedBase = (env.APP_URL?.trim() || originBase || '').replace(/\/+$/, '');
  const webhookUrl = resolvedBase ? `${resolvedBase}/api/payments/wave/webhook` : '/api/payments/wave/webhook';

  return {
    configured: apiKeyPresent && webhookSecretPresent,
    apiKeyPresent,
    webhookSecretPresent,
    appUrlPresent,
    missingKeys,
    webhookUrl,
  };
}

export async function createWaveCheckoutSession(
  apiKey: string,
  payload: WaveCheckoutSessionRequest,
  fetchFn: FetchLike = fetch
): Promise<
  | { ok: true; session: WaveCheckoutSessionResponse }
  | { ok: false; status: number; error: string; code: string }
> {
  if (!apiKey || !apiKey.trim()) {
    return {
      ok: false,
      status: 503,
      code: 'WAVE_NOT_CONFIGURED',
      error: 'Configuration Wave nécessaire : clé API serveur WAVE_API_KEY manquante.',
    };
  }

  let response: Response;
  try {
    response = await fetchFn(`${WAVE_API_BASE}/checkout/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: String(Math.round(payload.amountFcfa)),
        currency: payload.currency,
        client_reference: payload.clientReference,
        success_url: payload.successUrl,
        error_url: payload.errorUrl,
      }),
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'WAVE_NETWORK_ERROR',
      error: `Impossible de contacter l’API Wave Checkout (${
        err instanceof Error ? err.message : 'erreur réseau'
      }).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (!response.ok || typeof body.id !== 'string' || typeof body.wave_launch_url !== 'string') {
    const waveMsg =
      typeof body.message === 'string'
        ? body.message
        : typeof body.error_message === 'string'
          ? body.error_message
          : `Wave API HTTP ${response.status}`;
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 400 : 502,
      code: 'WAVE_API_ERROR',
      error: `Wave Checkout a refusé la création de session : ${waveMsg}`,
    };
  }

  return {
    ok: true,
    session: body as unknown as WaveCheckoutSessionResponse,
  };
}

export async function fetchWaveCheckoutSession(
  apiKey: string,
  providerSessionId: string,
  fetchFn: FetchLike = fetch
): Promise<
  | { ok: true; session: WaveCheckoutSessionResponse }
  | { ok: false; status: number; error: string; code: string }
> {
  if (!apiKey || !apiKey.trim()) {
    return {
      ok: false,
      status: 503,
      code: 'WAVE_NOT_CONFIGURED',
      error: 'Configuration Wave nécessaire : WAVE_API_KEY non configurée.',
    };
  }

  let response: Response;
  try {
    response = await fetchFn(
      `${WAVE_API_BASE}/checkout/sessions/${encodeURIComponent(providerSessionId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey.trim()}`,
        },
      }
    );
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'WAVE_NETWORK_ERROR',
      error: `Erreur réseau lors de la vérification Wave (${
        err instanceof Error ? err.message : 'échec connexion'
      }).`,
    };
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (!response.ok || typeof body.id !== 'string') {
    return {
      ok: false,
      status: 502,
      code: 'WAVE_VERIFY_ERROR',
      error: `Impossible de vérifier la session Wave (HTTP ${response.status}).`,
    };
  }

  return {
    ok: true,
    session: body as unknown as WaveCheckoutSessionResponse,
  };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i += 1) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export async function signWavePayload(
  rawBody: string,
  timestampSeconds: string,
  webhookSecret: string
): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${timestampSeconds}${rawBody}`)
  );
  return `t=${timestampSeconds},v1=${bytesToHex(new Uint8Array(sigBuf))}`;
}

/**
 * Verifies the Wave webhook `Wave-Signature` header (`t=<unix_ts>,v1=<hmac_sha256_hex>`)
 * using HMAC-SHA256 over `<timestamp><rawBody>` and replay-window tolerance (default 10 minutes).
 */
export async function verifyWaveWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  webhookSecret: string | undefined,
  options: { nowSeconds?: number; maxSkewSeconds?: number } = {}
): Promise<boolean> {
  if (!webhookSecret || !webhookSecret.trim() || !signatureHeader || !signatureHeader.trim()) {
    return false;
  }

  const parts = signatureHeader.split(',').map((s) => s.trim());
  let timestamp = '';
  const v1Signatures: string[] = [];

  for (const part of parts) {
    if (part.startsWith('t=')) {
      timestamp = part.slice(2).trim();
    } else if (part.startsWith('v1=')) {
      v1Signatures.push(part.slice(3).trim());
    }
  }

  if (!timestamp || v1Signatures.length === 0) {
    return false;
  }

  const tsNum = Number(timestamp);
  const nowSec = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxSkew = options.maxSkewSeconds ?? 600;
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > maxSkew) {
    return false;
  }

  const expectedHeader = await signWavePayload(rawBody, timestamp, webhookSecret.trim());
  const expectedV1 = expectedHeader.split(',v1=')[1] || '';

  return v1Signatures.some((sig) => constantTimeHexEqual(sig, expectedV1));
}
