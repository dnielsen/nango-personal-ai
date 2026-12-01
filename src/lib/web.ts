/**
 * Public web requests, sent through Nango's "unauthenticated" provider so that even
 * plain page fetches are logged and retried by Nango like every other integration.
 */
import { getNango, INTEGRATIONS, requireConnectionId } from './nango';

const MAX_PAGE_CHARS = 100_000;

export async function webRequest(opts: {
  url: string;
  method?: 'GET' | 'POST';
  data?: string;
  headers?: Record<string, string>;
}): Promise<{ status: number; body: string }> {
  const connectionId = await requireConnectionId('web');
  const u = new URL(opts.url);
  const res = await getNango().proxy({
    method: opts.method ?? 'GET',
    providerConfigKey: INTEGRATIONS.web.key,
    connectionId,
    baseUrlOverride: u.origin,
    endpoint: `${u.pathname}${u.search}`,
    data: opts.data,
    headers: opts.headers,
    responseType: 'text',
    retries: 2,
  });
  return { status: res.status, body: String(res.data ?? '') };
}

/** Fetch a page and reduce it to readable text. */
export async function scrapeText(url: string): Promise<string> {
  const { body } = await webRequest({ url, headers: { 'User-Agent': 'Mozilla/5.0 (meeting-notes app)' } });
  const text = htmlToText(body);
  return text.length > MAX_PAGE_CHARS ? `${text.slice(0, MAX_PAGE_CHARS)}\n[page truncated at ${MAX_PAGE_CHARS} characters]` : text;
}

function htmlToText(html: string): string {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
  const body = html
    .replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
  return title ? `${title}\n\n${body}` : body;
}
