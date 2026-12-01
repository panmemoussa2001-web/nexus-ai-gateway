import type { AuthEmailHooks } from '../shared/authCore.ts';
import {
  NexusAuthService,
  hashPassword,
  isValidEmail,
  normalizeDeviceLabel,
  parseCookies,
  verifyPassword,
  type UserWorkspaceData,
} from '../shared/authCore.ts';
import { NexusSaasService, type SaasServiceOptions } from '../shared/saasService.ts';
import type { PaymentEnvConfig } from '../shared/paymentProviders.ts';
import { NodeSqliteAdapter } from './sqliteStore.ts';

export {
  NexusAuthService,
  NexusSaasService,
  hashPassword,
  isValidEmail,
  normalizeDeviceLabel,
  parseCookies,
  verifyPassword,
};
export type { UserWorkspaceData, PaymentEnvConfig };

export function readPaymentEnvFromProcess(): PaymentEnvConfig {
  return {
    APP_URL: process.env.APP_URL,
    MERCHANT_PAYOUT_PHONE: process.env.MERCHANT_PAYOUT_PHONE,
    WAVE_API_KEY: process.env.WAVE_API_KEY,
    WAVE_WEBHOOK_SECRET: process.env.WAVE_WEBHOOK_SECRET,
    ORANGE_MONEY_CLIENT_ID: process.env.ORANGE_MONEY_CLIENT_ID,
    ORANGE_MONEY_CLIENT_SECRET: process.env.ORANGE_MONEY_CLIENT_SECRET,
    ORANGE_MONEY_MERCHANT_KEY: process.env.ORANGE_MONEY_MERCHANT_KEY,
    ORANGE_MONEY_ENV: process.env.ORANGE_MONEY_ENV,
    PAYPAL_CLIENT_ID: process.env.PAYPAL_CLIENT_ID,
    PAYPAL_CLIENT_SECRET: process.env.PAYPAL_CLIENT_SECRET,
    PAYPAL_WEBHOOK_ID: process.env.PAYPAL_WEBHOOK_ID,
    PAYPAL_ENV: process.env.PAYPAL_ENV,
    PAYPAL_CURRENCY: process.env.PAYPAL_CURRENCY,
  };
}

export function createNodeAuthService(options: {
  dbFilePath: string;
  sessionSecret: string;
  adminBootstrapSecret?: string;
  allowPreviewCodes?: boolean;
  emailHooks?: AuthEmailHooks;
  saasOptions?: SaasServiceOptions;
}): { service: NexusAuthService; saasService: NexusSaasService; adapter: NodeSqliteAdapter } {
  const adapter = new NodeSqliteAdapter(options.dbFilePath);
  const service = new NexusAuthService(adapter, {
    sessionSecret: options.sessionSecret,
    adminBootstrapSecret: options.adminBootstrapSecret,
    allowPreviewCodes: options.allowPreviewCodes,
    emailHooks: options.emailHooks,
  });
  const defaultPaymentEnv = readPaymentEnvFromProcess();
  const saasService = new NexusSaasService(
    adapter,
    options.saasOptions ?? {
      waveEnv: defaultPaymentEnv,
      paymentEnv: defaultPaymentEnv,
    }
  );
  return { service, saasService, adapter };
}
