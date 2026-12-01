import { NextResponse } from 'next/server';
import { createPublicWebConnection, ensureIntegration, INTEGRATIONS, getNango, proxyErrorMessage, type IntegrationName } from '@/lib/nango';

/**
 * Creates the integration in Nango if it's missing, then either connects it directly
 * (public web needs no login) or returns a Nango Connect session token for the browser.
 */
export async function POST(req: Request) {
  const { name } = (await req.json()) as { name: IntegrationName };
  const def = INTEGRATIONS[name];
  if (!def) return NextResponse.json({ error: 'Unknown integration' }, { status: 400 });

  try {
    await ensureIntegration(name);
    if (name === 'web') {
      await createPublicWebConnection();
      return NextResponse.json({ connected: true });
    }
    const { data } = await getNango().createConnectSession({
      tags: { end_user_id: 'meeting-notes-app' },
      allowed_integrations: [def.key],
      // Users only paste their API key; the API version is filled in for them.
      ...(name === 'anthropic'
        ? { integrations_config_defaults: { [def.key]: { connection_config: { version: '2023-06-01' } } } }
        : {}),
    });
    return NextResponse.json({ token: data.token });
  } catch (err) {
    return NextResponse.json({ error: proxyErrorMessage(err) }, { status: 500 });
  }
}
