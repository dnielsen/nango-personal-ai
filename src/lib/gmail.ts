/** Sends email through the Gmail API via the google-mail Nango connection. */
import { randomUUID } from 'node:crypto';
import { getNango, INTEGRATIONS, requireConnectionId } from './nango';

function encodeHeader(value: string) {
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value).toString('base64')}?=`;
}

function part(contentType: string, body: string) {
  return [`Content-Type: ${contentType}; charset="UTF-8"`, 'Content-Transfer-Encoding: base64', '', Buffer.from(body).toString('base64')];
}

/** Sends a plain-text email, with an HTML version alongside it when `html` is given. */
export async function sendEmail(input: { to: string[]; subject: string; text: string; html?: string }) {
  const headers = [`To: ${input.to.join(', ')}`, `Subject: ${encodeHeader(input.subject)}`, 'MIME-Version: 1.0'];
  let lines: string[];
  if (input.html) {
    const boundary = `b-${randomUUID()}`;
    lines = [
      ...headers,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      ...part('text/plain', input.text),
      `--${boundary}`,
      ...part('text/html', input.html),
      `--${boundary}--`,
    ];
  } else {
    lines = [...headers, ...part('text/plain', input.text)];
  }

  await getNango().proxy({
    method: 'POST',
    providerConfigKey: INTEGRATIONS.google.key,
    connectionId: await requireConnectionId('google'),
    // The shared Google connection defaults to www.googleapis.com; Gmail lives on its own host.
    baseUrlOverride: 'https://gmail.googleapis.com',
    endpoint: '/gmail/v1/users/me/messages/send',
    data: { raw: Buffer.from(lines.join('\r\n')).toString('base64url') },
  });
}
