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
import { NodeSqliteAdapter } from './sqliteStore.ts';

export {
  NexusAuthService,
  hashPassword,
  isValidEmail,
  normalizeDeviceLabel,
  parseCookies,
  verifyPassword,
};
export type { UserWorkspaceData };

export function createNodeAuthService(options: {
  dbFilePath: string;
  sessionSecret: string;
  adminBootstrapSecret?: string;
  allowPreviewCodes?: boolean;
  emailHooks?: AuthEmailHooks;
}): { service: NexusAuthService; adapter: NodeSqliteAdapter } {
  const adapter = new NodeSqliteAdapter(options.dbFilePath);
  const service = new NexusAuthService(adapter, {
    sessionSecret: options.sessionSecret,
    adminBootstrapSecret: options.adminBootstrapSecret,
    allowPreviewCodes: options.allowPreviewCodes,
    emailHooks: options.emailHooks,
  });
  return { service, adapter };
}
