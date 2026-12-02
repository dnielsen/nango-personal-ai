/**
 * Every outside call in this app goes through Nango. This file holds the shared client,
 * the list of integrations, and a helper to find the connection for each one.
 */
import { Nango } from '@nangohq/node';

let client: Nango | undefined;

/** The shared Nango client, created on first use so builds work without a key. */
export function getNango(): Nango {
  if (!process.env.NANGO_SECRET_KEY) throw new Error('NANGO_SECRET_KEY is not set. Copy .env.example to .env.local and add it.');
  client ??= new Nango({
    secretKey: process.env.NANGO_SECRET_KEY,
    ...(process.env.NANGO_HOST ? { host: process.env.NANGO_HOST } : {}),
  });
  return client;
}

export const INTEGRATIONS = {
  forms: {
    key: 'google-forms',
    provider: 'google-forms',
    label: 'Google Forms',
    purpose: 'Reads the collaborator form and its responses',
    scopes: 'https://www.googleapis.com/auth/forms.body.readonly,https://www.googleapis.com/auth/forms.responses.readonly',
  },
  // One Google connection for both Calendar and Gmail.
  google: {
    key: 'google',
    provider: 'google',
    label: 'Google Calendar & Gmail',
    purpose: 'Lists your meetings and sends the summary email',
    scopes: 'https://www.googleapis.com/auth/calendar.events.readonly,https://www.googleapis.com/auth/gmail.send',
  },
  anthropic: {
    key: 'anthropic',
    provider: 'anthropic',
    label: 'Anthropic (Claude)',
    purpose: 'Writes the meeting summary',
    scopes: undefined,
  },
  web: {
    key: 'public-web',
    provider: 'unauthenticated',
    label: 'Public web',
    purpose: 'Scrapes linked pages and submits the public Google Form',
    scopes: undefined,
  },
} as const;

export type IntegrationName = keyof typeof INTEGRATIONS;

export class NotConnectedError extends Error {
  constructor(name: IntegrationName) {
    super(`${INTEGRATIONS[name].label} is not connected yet. Open /setup to connect it.`);
  }
}

/** The most recently created Nango connection for an integration, or null. */
export async function findConnectionId(name: IntegrationName): Promise<string | null> {
  const { connections } = await getNango().listConnections({ integrationId: INTEGRATIONS[name].key });
  const latest = [...connections].sort((a, b) => String(b.created).localeCompare(String(a.created)))[0];
  return latest?.connection_id ?? null;
}

export async function requireConnectionId(name: IntegrationName): Promise<string> {
  const id = await findConnectionId(name);
  if (!id) throw new NotConnectedError(name);
  return id;
}

/** Make sure the integration exists in Nango, creating it on first use. */
export async function ensureIntegration(name: IntegrationName): Promise<void> {
  const def = INTEGRATIONS[name];
  const { configs } = await getNango().listIntegrations();
  if (configs.some((c) => c.unique_key === def.key)) return;

  const isGoogle = name === 'forms' || name === 'google';
  if (isGoogle && !(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)) {
    throw new Error(
      `Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local (or create the "${def.key}" integration in the Nango dashboard).`,
    );
  }
  await getNango().createIntegration({
    provider: def.provider,
    unique_key: def.key,
    display_name: def.label,
    ...(isGoogle
      ? {
          credentials: {
            type: 'OAUTH2',
            client_id: process.env.GOOGLE_CLIENT_ID!,
            client_secret: process.env.GOOGLE_CLIENT_SECRET!,
            scopes: def.scopes,
          },
        }
      : {}),
  } as Parameters<Nango['createIntegration']>[0]);
}

/** Pull a readable message out of a failed Nango proxy call (axios error). */
export function proxyErrorMessage(err: unknown): string {
  const e = err as { response?: { status?: number; data?: unknown }; message?: string };
  if (e.response) {
    const body = e.response.data as { error?: { message?: string } | string; message?: string } | string | undefined;
    // Google and Anthropic both put a readable message in error.message; prefer it over the raw body.
    const readable =
      typeof body === 'object' && body
        ? (typeof body.error === 'object' ? body.error?.message : body.error) ?? body.message
        : undefined;
    const data = readable ?? (typeof body === 'string' ? body.slice(0, 300) : JSON.stringify(body));
    return `HTTP ${e.response.status}: ${data}`;
  }
  return e.message ?? String(err);
}

/** The public-web integration needs no login, so its connection is created server-side. */
export async function createPublicWebConnection(): Promise<void> {
  const host = process.env.NANGO_HOST || 'https://api.nango.dev';
  const res = await fetch(`${host}/connections`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.NANGO_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider_config_key: INTEGRATIONS.web.key,
      connection_id: 'public-web',
      credentials: { type: 'NONE' },
    }),
  });
  if (!res.ok) throw new Error(`Nango could not create the public-web connection: HTTP ${res.status} ${await res.text()}`);
}
