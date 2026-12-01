/**
 * Calls the Claude Messages API through the anthropic Nango connection
 * (Nango adds the x-api-key and anthropic-version headers).
 */
import { getNango, INTEGRATIONS, requireConnectionId } from './nango';

const MODEL = () => process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';

interface MessagesResponse {
  content: { type: string; text?: string }[];
  stop_reason: string;
  stop_details?: { category?: string | null; explanation?: string } | null;
}

async function ask(opts: { system: string; content: string; effort: 'low' | 'medium'; maxTokens: number; task: string }): Promise<string> {
  const res = await getNango().proxy<MessagesResponse>({
    method: 'POST',
    providerConfigKey: INTEGRATIONS.anthropic.key,
    connectionId: await requireConnectionId('anthropic'),
    endpoint: '/v1/messages',
    // Server-side fallback: if the model declines, Anthropic retries on a fallback model.
    headers: { 'anthropic-beta': 'server-side-fallback-2026-07-01' },
    data: {
      model: MODEL(),
      max_tokens: opts.maxTokens,
      thinking: { type: 'adaptive' },
      output_config: { effort: opts.effort },
      fallbacks: 'default',
      system: opts.system,
      messages: [{ role: 'user', content: opts.content }],
    },
    retries: 2,
  });

  const msg = res.data;
  if (msg.stop_reason === 'refusal') {
    throw new Error(`Claude declined to ${opts.task}${msg.stop_details?.explanation ? `: ${msg.stop_details.explanation}` : '.'}`);
  }
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('').trim();
  if (!text) throw new Error(`Claude returned nothing for "${opts.task}" (stop reason: ${msg.stop_reason}).`);
  return text;
}

export function summarize(notes: string): Promise<string> {
  return ask({
    task: 'summarize these notes',
    effort: 'medium',
    maxTokens: 8000,
    system:
      'You summarize shared meeting notes for the people who attended. ' +
      'Write plain text (no Markdown headings or bold). Start with a two or three sentence overview, ' +
      'then "Key points:" and "Action items:" as short lists using "- " bullets. ' +
      'Use what the linked pages say when it is relevant, and do not invent anything that is not in the notes.',
    content: notes,
  });
}

/** A name of at most three words for a page of meeting notes, based on its first note. */
export async function nameNotes(firstNote: string): Promise<string> {
  const raw = await ask({
    task: 'name these notes',
    effort: 'low',
    maxTokens: 2000,
    system:
      'You name pages of shared meeting notes. Reply with only the name: one to three words in Title Case, ' +
      'describing the topic of the meeting. No quotes, no punctuation, and do not use the word "Notes".',
    content: firstNote,
  });
  const words = raw
    .split('\n')[0]
    .replace(/["'“”‘’.,:;!?*_#()[\]]/g, '')
    .split(/\s+/)
    .filter((w) => w && w.toLowerCase() !== 'notes')
    .slice(0, 3);
  if (words.length === 0) throw new Error(`Claude returned an unusable name: "${raw.slice(0, 50)}"`);
  return words.join(' ');
}
