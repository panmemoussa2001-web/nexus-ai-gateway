import { timingSafeEqualStrings, sha256Hex } from './authCore';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(secret: string): Promise<CryptoKey> {
  const keyMaterial = await globalThis.crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`nexus-aes-v1:${secret}`)
  );
  return globalThis.crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function encryptSecret(plaintext: string, secret: string): Promise<string> {
  const key = await deriveAesKey(secret);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);
  const cipherBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as Uint8Array<ArrayBuffer> },
    key,
    encoder.encode(plaintext)
  );
  return `enc:v1:${bytesToBase64Url(iv)}:${bytesToBase64Url(new Uint8Array(cipherBuf))}`;
}

export async function decryptSecret(stored: string | null | undefined, secret: string): Promise<string | null> {
  if (!stored) return null;
  if (!stored.startsWith('enc:v1:')) return null;
  const parts = stored.split(':');
  if (parts.length !== 4) return null;
  try {
    const iv = base64UrlToBytes(parts[2]);
    const data = base64UrlToBytes(parts[3]);
    const key = await deriveAesKey(secret);
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as Uint8Array<ArrayBuffer> },
      key,
      data as Uint8Array<ArrayBuffer>
    );
    return decoder.decode(plainBuf);
  } catch {
    return null;
  }
}

export function maskApiSecret(raw: string | undefined | null): string {
  const val = (raw ?? '').trim();
  if (!val) return '';
  if (val.length <= 6) return '••••••';
  return `${val.slice(0, 3)}••••${val.slice(-4)}`;
}

export function isPrivateOrUnsafeHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // IPv6 loopback, unique local, or link-local
  if (
    host === '::1' ||
    host === '::' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80')
  ) {
    return true;
  }

  // IPv4 literal checks
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }

  return false;
}

export function validateSafeHttpsUrl(
  rawUrl: string
): { ok: true; normalizedUrl: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'URL HTTPS requise pour ce connecteur.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Format d’URL invalide.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Seules les URL HTTPS publiques sont autorisées par sécurité SSRF.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Les identifiants intégrés dans l’URL ne sont pas autorisés.' };
  }
  if (isPrivateOrUnsafeHost(parsed.hostname)) {
    return {
      ok: false,
      error: 'Cible réseau privée ou locale refusée par la protection SSRF NEXUS.',
    };
  }
  return { ok: true, normalizedUrl: parsed.toString() };
}

export async function signPayloadHmacSha256(secret: string, timestampSec: string, rawBody: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${timestampSec}.${rawBody}`)
  );
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `t=${timestampSec},v1=${hex}`;
}

export async function verifySignedPayloadHmacSha256(
  secret: string,
  header: string | null | undefined,
  rawBody: string,
  maxSkewSec = 300
): Promise<boolean> {
  if (!header) return false;
  const parts = header.split(',').map((p) => p.trim());
  const tPart = parts.find((p) => p.startsWith('t='));
  const v1Part = parts.find((p) => p.startsWith('v1='));
  if (!tPart || !v1Part) return false;
  const ts = Number(tPart.slice(2));
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > maxSkewSec) {
    return false;
  }
  const expected = await signPayloadHmacSha256(secret, String(ts), rawBody);
  const expectedV1 = expected.split(',')[1]?.slice(3) ?? '';
  const providedV1 = v1Part.slice(3).trim();
  return timingSafeEqualStrings(expectedV1, providedV1);
}

export async function hashEmailNormalized(email: string): Promise<string> {
  return sha256Hex(`nexus-email:${email.trim().toLowerCase()}`);
}

export function genId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
}

