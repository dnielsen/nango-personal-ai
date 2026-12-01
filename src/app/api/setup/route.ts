import { NextResponse } from 'next/server';
import { getFormInfo } from '@/lib/google-form';
import { findConnectionId, INTEGRATIONS, getNango, proxyErrorMessage, type IntegrationName } from '@/lib/nango';

export const dynamic = 'force-dynamic';

/** What's configured and connected, for the /setup page. */
export async function GET() {
  if (!process.env.NANGO_SECRET_KEY) {
    return NextResponse.json({ error: 'NANGO_SECRET_KEY is not set. Copy .env.example to .env.local and add it.' }, { status: 500 });
  }
  try {
    const { configs } = await getNango().listIntegrations();
    const integrations = await Promise.all(
      (Object.keys(INTEGRATIONS) as IntegrationName[]).map(async (name) => {
        const def = INTEGRATIONS[name];
        const exists = configs.some((c) => c.unique_key === def.key);
        return {
          name,
          key: def.key,
          label: def.label,
          purpose: def.purpose,
          connected: exists ? Boolean(await findConnectionId(name)) : false,
        };
      }),
    );

    let form: { questions: string[]; mapped: Record<string, string | null> } | { error: string } | null = null;
    if (integrations.find((i) => i.name === 'forms')?.connected) {
      try {
        const info = await getFormInfo();
        form = {
          questions: info.questions.map((q) => q.title),
          mapped: Object.fromEntries(Object.entries(info.fields).map(([k, q]) => [k, q?.title ?? null])),
        };
      } catch (err) {
        form = { error: proxyErrorMessage(err) };
      }
    }
    return NextResponse.json({ integrations, form, formId: process.env.GOOGLE_FORM_ID || null });
  } catch (err) {
    return NextResponse.json({ error: proxyErrorMessage(err) }, { status: 500 });
  }
}
