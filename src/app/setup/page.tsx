'use client';

import { useCallback, useEffect, useState } from 'react';
import Nango from '@nangohq/frontend';
import { Button } from '@/components/ui/button';

interface Status {
  error?: string;
  formId?: string | null;
  integrations?: { name: string; key: string; label: string; purpose: string; connected: boolean }[];
  form?: { questions: string[]; mapped: Record<string, string | null> } | { error: string } | null;
}

export default function SetupPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setStatus(await (await fetch('/api/setup', { cache: 'no-store' })).json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function connect(name: string) {
    setBusy(name);
    setError(null);
    try {
      const res = await fetch('/api/setup/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      if (body.token) {
        new Nango().openConnectUI({
          sessionToken: body.token,
          onEvent: (event) => {
            if (event.type === 'connect' || event.type === 'close') load();
          },
        });
      } else {
        await load();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const form = status?.form;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Setup</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Every integration runs through Nango. Connect each one once; the whole app shares the connections.
        </p>
      </div>

      {status?.error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{status.error}</p>}
      {error && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section>
        <h2 className="section-bar">Integrations</h2>
        {!status ? (
          <p className="px-3 py-4 text-sm text-neutral-500">Loading…</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {status.integrations?.map((i) => (
              <li key={i.name} className="flex items-center justify-between gap-4 px-3 py-3">
                <div>
                  <p className="text-sm font-medium">
                    {i.label} <span className="font-normal text-neutral-400">({i.key})</span>
                  </p>
                  <p className="text-xs text-neutral-500">{i.purpose}</p>
                </div>
                {i.connected ? (
                  <span className="text-sm font-medium text-green-700">✓ Connected</span>
                ) : (
                  <Button size="sm" onClick={() => connect(i.name)} disabled={busy !== null}>
                    {busy === i.name ? 'Connecting…' : 'Connect'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {form && (
        <section>
          <h2 className="section-bar">Collaborator form</h2>
          <div className="space-y-2 px-3 py-3 text-sm">
            {'error' in form ? (
              <p className="text-red-700">Could not read the Google Form: {form.error}</p>
            ) : (
              <>
                <p className="text-neutral-600">Questions found: {form.questions.map((q) => `“${q}”`).join(', ') || 'none'}</p>
                <ul className="space-y-1">
                  {[
                    ['email', 'Email'],
                    ['link', 'Link to project'],
                    ['projectDate', 'Project date'],
                    ['timestamp', 'Timestamp (optional — Google records one anyway)'],
                  ].map(([k, label]) => (
                    <li key={k}>
                      {label}: {form.mapped[k] ? <span className="text-green-700">“{form.mapped[k]}”</span> : <span className="text-neutral-400">not found</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
