'use client';

import Nango from '@nangohq/frontend';

/**
 * Connect an integration from the browser: the server creates the integration if needed and
 * returns a Nango Connect session; `onDone` runs when the user finishes or closes the popup.
 */
export async function connectIntegration(name: string, onDone: () => void): Promise<void> {
  const res = await fetch('/api/setup/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  if (!body.token) return onDone();
  new Nango().openConnectUI({
    sessionToken: body.token,
    onEvent: (event) => {
      if (event.type === 'connect' || event.type === 'close') onDone();
    },
  });
}
