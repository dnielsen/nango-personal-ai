/**
 * The collaborator list lives in a Google Form.
 *  - Reading (form structure + responses) uses the Google Forms API via the google-forms connection.
 *  - Submitting uses the form's public formResponse endpoint via the public-web connection,
 *    because the Google Forms API has no "submit a response" call.
 */
import { getNango, INTEGRATIONS, requireConnectionId } from './nango';
import { webRequest } from './web';

const FORM_ID = () => process.env.GOOGLE_FORM_ID || '1rI7DdW8QL846ZeRnj6C0boj0DYEBIebyVA2ZS-Sa-L4';

interface FormQuestion {
  questionId: string;
  title: string;
  kind: 'text' | 'date' | 'time' | 'other';
  includeTime: boolean;
}

interface FormInfo {
  responderUri: string;
  questions: FormQuestion[];
  fields: {
    email?: FormQuestion;
    link?: FormQuestion;
    projectDate?: FormQuestion;
    timestamp?: FormQuestion;
  };
}

interface FormsApiForm {
  responderUri: string;
  items?: {
    title?: string;
    questionItem?: {
      question: {
        questionId: string;
        textQuestion?: object;
        dateQuestion?: { includeTime?: boolean };
        timeQuestion?: object;
      };
    };
  }[];
}

interface FormsApiResponses {
  responses?: { createTime: string; answers?: Record<string, { textAnswers?: { answers?: { value: string }[] } }> }[];
  nextPageToken?: string;
}

async function formsGet<T>(endpoint: string, params?: Record<string, string>): Promise<T> {
  const res = await getNango().proxy<T>({
    method: 'GET',
    providerConfigKey: INTEGRATIONS.forms.key,
    connectionId: await requireConnectionId('forms'),
    endpoint,
    params,
    retries: 2,
  });
  return res.data;
}

/** Load the form and work out which question is which, by title. */
export async function getFormInfo(): Promise<FormInfo> {
  const form = await formsGet<FormsApiForm>(`/v1/forms/${FORM_ID()}`);
  const questions: FormQuestion[] = (form.items ?? [])
    .filter((i) => i.questionItem)
    .map((i) => {
      const q = i.questionItem!.question;
      return {
        questionId: q.questionId,
        title: i.title ?? '',
        kind: q.textQuestion ? 'text' : q.dateQuestion ? 'date' : q.timeQuestion ? 'time' : 'other',
        includeTime: Boolean(q.dateQuestion?.includeTime),
      };
    });

  const find = (re: RegExp, exclude?: FormQuestion[]) =>
    questions.find((q) => re.test(q.title) && !exclude?.includes(q));
  const email = find(/e-?mail/i);
  const link = find(/link|url/i);
  const timestamp = find(/timestamp/i);
  const projectDate = find(/date/i, [timestamp].filter(Boolean) as FormQuestion[]);

  return { responderUri: form.responderUri, questions, fields: { email, link, projectDate, timestamp } };
}

/** Google Forms' entry.<id> field name is the question ID read as a hex number. */
function entryName(q: FormQuestion) {
  return `entry.${parseInt(q.questionId, 16)}`;
}

function appendDate(body: URLSearchParams, q: FormQuestion, d: Date) {
  const name = entryName(q);
  if (q.kind === 'date') {
    body.append(`${name}_year`, String(d.getFullYear()));
    body.append(`${name}_month`, String(d.getMonth() + 1));
    body.append(`${name}_day`, String(d.getDate()));
    if (q.includeTime) {
      body.append(`${name}_hour`, String(d.getHours()).padStart(2, '0'));
      body.append(`${name}_minute`, String(d.getMinutes()).padStart(2, '0'));
    }
  } else if (q.kind === 'time') {
    body.append(`${name}_hour`, String(d.getHours()).padStart(2, '0'));
    body.append(`${name}_minute`, String(d.getMinutes()).padStart(2, '0'));
  } else {
    body.append(name, d.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }));
  }
}

export async function submitCollaborator(input: { email: string; projectUrl: string; projectCreatedAt: string }) {
  const info = await getFormInfo();
  const { email, link, projectDate, timestamp } = info.fields;
  if (!email || !link) {
    throw new Error(
      `The Google Form needs an "Email" question and a "Link"/"URL" question. Found: ${info.questions.map((q) => `"${q.title}"`).join(', ') || 'no questions'}.`,
    );
  }

  const body = new URLSearchParams();
  body.append(entryName(email), input.email);
  body.append(entryName(link), input.projectUrl);
  if (projectDate) appendDate(body, projectDate, new Date(input.projectCreatedAt));
  // Google also stamps every response with its own Timestamp; fill a Timestamp question if the form has one.
  if (timestamp) appendDate(body, timestamp, new Date());

  const { status } = await webRequest({
    url: info.responderUri.replace(/\/viewform.*$/, '/formResponse'),
    method: 'POST',
    data: body.toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  if (status >= 400) throw new Error(`Google Form rejected the response (HTTP ${status}).`);
  delete cache.__collaborators; // so the new collaborator shows up right away
}

// Collaborators per note, read from the form's responses. Cached briefly so page loads
// and the 4-second polling don't call Google every time.
const CACHE_MS = 30_000;
const cache = globalThis as unknown as { __collaborators?: { at: number; byNote: Map<string, string[]> } };

async function loadCollaborators(): Promise<Map<string, string[]>> {
  const info = await getFormInfo();
  const { email, link } = info.fields;
  if (!email || !link) throw new Error('The Google Form needs an "Email" question and a "Link"/"URL" question.');

  const sets = new Map<string, Set<string>>();
  let pageToken: string | undefined;
  do {
    const page = await formsGet<FormsApiResponses>(`/v1/forms/${FORM_ID()}/responses`, pageToken ? { pageToken } : undefined);
    for (const r of page.responses ?? []) {
      const value = (q: FormQuestion) => r.answers?.[q.questionId]?.textAnswers?.answers?.[0]?.value?.trim() ?? '';
      // Links added before the /projects → /notes rename still count.
      const noteId = value(link).replace(/\/+$/, '').match(/\/(?:notes|projects)\/([^/?#]+)$/)?.[1];
      const address = value(email).toLowerCase();
      if (!noteId || !address) continue;
      if (!sets.has(noteId)) sets.set(noteId, new Set());
      sets.get(noteId)!.add(address);
    }
    pageToken = page.nextPageToken;
  } while (pageToken);

  const byNote = new Map([...sets].map(([id, set]) => [id, [...set]]));
  cache.__collaborators = { at: Date.now(), byNote };
  return byNote;
}

/** Collaborator emails for every note. Pass fresh=true to skip the cache. */
export async function getCollaboratorsByNote(fresh = false): Promise<Map<string, string[]>> {
  const c = cache.__collaborators;
  if (!fresh && c && Date.now() - c.at < CACHE_MS) return c.byNote;
  return loadCollaborators();
}

/** Every email address in the form whose project link points at this note (always fresh). */
export async function getCollaboratorEmails(projectId: string): Promise<string[]> {
  return (await getCollaboratorsByNote(true)).get(projectId) ?? [];
}

/** Collaborator counts per note, or null when the form can't be read (e.g. not connected yet). */
export async function getCollaboratorCounts(): Promise<Map<string, number> | null> {
  try {
    const byNote = await getCollaboratorsByNote();
    return new Map([...byNote].map(([id, emails]) => [id, emails.length]));
  } catch (err) {
    console.warn('Could not read collaborators:', (err as Error).message);
    return null;
  }
}
