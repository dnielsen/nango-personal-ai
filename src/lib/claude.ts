/**
 * Calls the Claude Messages API through the anthropic Nango connection
 * (Nango adds the x-api-key and anthropic-version headers).
 */
import { getNango, INTEGRATIONS, proxyErrorMessage, requireConnectionId } from './nango';

const MODEL = () => process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';

interface ContentBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
}

interface MessagesResponse {
  content: ContentBlock[];
  stop_reason: string;
  stop_details?: { category?: string | null; explanation?: string } | null;
}

/** One Messages API request through Nango. */
async function callMessages(body: Record<string, unknown>, task: string): Promise<MessagesResponse> {
  const res = await getNango().proxy<MessagesResponse>({
    method: 'POST',
    providerConfigKey: INTEGRATIONS.anthropic.key,
    connectionId: await requireConnectionId('anthropic'),
    endpoint: '/v1/messages',
    // Server-side fallback: if the model declines, Anthropic retries on a fallback model.
    headers: { 'anthropic-beta': 'server-side-fallback-2026-07-01' },
    data: { model: MODEL(), thinking: { type: 'adaptive' }, fallbacks: 'default', ...body },
    retries: 2,
  });
  const msg = res.data;
  if (msg.stop_reason === 'refusal') {
    throw new Error(`Claude declined to ${task}${msg.stop_details?.explanation ? `: ${msg.stop_details.explanation}` : '.'}`);
  }
  return msg;
}

function finalText(msg: MessagesResponse, task: string): string {
  if (msg.stop_reason === 'max_tokens') throw new Error(`Claude ran out of room while trying to ${task}.`);
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('').trim();
  if (!text) throw new Error(`Claude returned nothing for "${task}" (stop reason: ${msg.stop_reason}).`);
  return text;
}

async function ask(opts: { system: string; content: string; effort: 'low' | 'medium'; maxTokens: number; task: string }): Promise<string> {
  const msg = await callMessages(
    {
      max_tokens: opts.maxTokens,
      output_config: { effort: opts.effort },
      system: opts.system,
      messages: [{ role: 'user', content: opts.content }],
    },
    opts.task,
  );
  return finalText(msg, opts.task);
}

/** A tool the assistant can call. `run` does the work (through Nango) and returns text for Claude. */
export interface AgentTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  run: (input: Record<string, unknown>) => Promise<string>;
}

/**
 * A small tool-use loop: Claude decides which tools to call, we run them,
 * and we send the results back until Claude writes its answer.
 */
export async function runAgent(opts: {
  task: string;
  system: string;
  prompt: string;
  tools: AgentTool[];
  effort: 'low' | 'medium';
  maxTurns?: number;
}): Promise<string> {
  const tools = opts.tools.map(({ run: _run, ...def }) => ({ ...def, strict: true }));
  const messages: { role: 'user' | 'assistant'; content: unknown }[] = [{ role: 'user', content: opts.prompt }];

  for (let turn = 0; turn < (opts.maxTurns ?? 8); turn++) {
    const msg = await callMessages(
      { max_tokens: 8000, output_config: { effort: opts.effort }, system: opts.system, tools, messages },
      opts.task,
    );
    if (msg.stop_reason !== 'tool_use') return finalText(msg, opts.task);

    // Send Claude's turn back unchanged (thinking blocks included), then all tool results in one message.
    messages.push({ role: 'assistant', content: msg.content });
    const results = await Promise.all(
      msg.content
        .filter((b) => b.type === 'tool_use')
        .map(async (b) => {
          const tool = opts.tools.find((t) => t.name === b.name);
          try {
            if (!tool) throw new Error(`Unknown tool "${b.name}"`);
            return { type: 'tool_result', tool_use_id: b.id, content: await tool.run((b.input ?? {}) as Record<string, unknown>) };
          } catch (err) {
            return { type: 'tool_result', tool_use_id: b.id, content: `Error: ${proxyErrorMessage(err)}`, is_error: true };
          }
        }),
    );
    messages.push({ role: 'user', content: results });
  }
  throw new Error(`Claude took too many steps trying to ${opts.task}.`);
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
