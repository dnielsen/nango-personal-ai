'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AddCollaboratorDialog } from '@/components/AddCollaboratorDialog';
import { ChooseEventDialog } from '@/components/ChooseEventDialog';
import type { ProjectWithCount } from '@/lib/db';
import { findUrls, formatDate, isUrl } from '@/lib/utils';

const POLL_MS = 4000;

/** Plain text with any URLs inside it turned into links. */
function Linkified({ text }: { text: string }) {
  const urls = findUrls(text);
  if (urls.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let rest = text;
  urls.forEach((url, i) => {
    const at = rest.indexOf(url);
    parts.push(rest.slice(0, at));
    parts.push(
      <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="link break-all">
        {url}
      </a>,
    );
    rest = rest.slice(at + url.length);
  });
  parts.push(rest);
  return <>{parts}</>;
}

export function ProjectView({ initial }: { initial: ProjectWithCount }) {
  const [project, setProject] = useState(initial);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState<string | null>(null); // non-null while editing
  const cancelTitle = useRef(false);
  const [sendState, setSendState] = useState<{ busy: boolean; message?: string; error?: boolean }>({ busy: false });

  const reload = useCallback(async () => {
    const res = await fetch(`/api/notes/${initial.id}`, { cache: 'no-store' });
    if (res.ok) setProject(await res.json());
  }, [initial.id]);

  // Collaborators see each other's notes and the latest summary by polling.
  useEffect(() => {
    const t = setInterval(reload, POLL_MS);
    return () => clearInterval(t);
  }, [reload]);

  async function submitEntry(e?: React.FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/notes/${project.id}/entries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? 'Could not save the note.');
      setDraft('');
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function saveTitle() {
    const title = titleDraft?.trim();
    setTitleDraft(null);
    if (cancelTitle.current) {
      cancelTitle.current = false;
      return;
    }
    if (!title || title === project.title) return;
    setProject((p) => ({ ...p, title }));
    const res = await fetch(`/api/notes/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) setError((await res.json()).error ?? 'Could not rename.');
    await reload();
  }

  async function sendSummary() {
    setSendState({ busy: true });
    const res = await fetch(`/api/notes/${project.id}/send-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageUrl: window.location.origin + window.location.pathname }),
    });
    const body = await res.json();
    setSendState(
      res.ok
        ? { busy: false, message: `Sent to ${body.sentTo.length} ${body.sentTo.length === 1 ? 'person' : 'people'}: ${body.sentTo.join(', ')}` }
        : { busy: false, message: body.error, error: true },
    );
  }

  const summary = project.summary;
  const calendar = project.calendarEvent;
  const updating = project.entries.length > (summary?.basedOn ?? 0);

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="text-xs text-neutral-500">
          <Link href="/" className="link">
            home
          </Link>{' '}
          › project
        </p>
        {titleDraft === null ? (
          <h1
            className="-mx-1 cursor-text rounded px-1 text-2xl font-semibold hover:bg-neutral-100"
            title="Click to edit"
            onClick={() => setTitleDraft(project.title)}
          >
            {project.title}
          </h1>
        ) : (
          <Input
            autoFocus
            aria-label="Title"
            value={titleDraft}
            maxLength={200}
            onChange={(e) => setTitleDraft(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                cancelTitle.current = true;
                e.currentTarget.blur();
              }
            }}
            className="h-auto px-1 py-0.5 text-2xl font-semibold"
          />
        )}
        <div className="flex flex-wrap items-center gap-3">
          <AddCollaboratorDialog projectId={project.id} onAdded={reload} />
          <ChooseEventDialog projectId={project.id} onChosen={reload} disabled={project.entries.length > 0} />
          {project.collaboratorCount !== null && (
            <span className="text-sm text-neutral-600">
              {project.collaboratorCount} {project.collaboratorCount === 1 ? 'collaborator' : 'collaborators'}
            </span>
          )}
        </div>
        {calendar && (
          <p className="text-sm text-neutral-600">
            Calendar event:{' '}
            {calendar.htmlLink ? (
              <a href={calendar.htmlLink} target="_blank" rel="noopener noreferrer" className="link">
                {calendar.summary}
              </a>
            ) : (
              calendar.summary
            )}
            {!calendar.allDay && calendar.start && ` · ${formatDate(calendar.start)}`}
            {calendar.status === 'pending' && <span className="ml-2 text-xs text-neutral-500">The assistant is reading the event…</span>}
            {calendar.status === 'error' && <span className="ml-2 text-xs text-red-600">Could not write the meeting context: {calendar.error}</span>}
          </p>
        )}
      </div>

      <section className="space-y-3">
        <h2 className="section-bar">Notes</h2>
        {project.entries.map((entry) => (
          <div
            key={entry.id}
            className={`rounded-md border px-3 py-2 ${entry.source === 'calendar' ? 'border-brand/30 bg-brand-light/40' : 'border-neutral-200 bg-neutral-50'}`}
          >
            {entry.source === 'calendar' && (
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-brand">Meeting context · from Google Calendar</p>
            )}
            <div className="whitespace-pre-wrap break-words text-sm">
              {isUrl(entry.text) ? (
                <a href={entry.text.trim()} target="_blank" rel="noopener noreferrer" className="link break-all">
                  {entry.text.trim()}
                </a>
              ) : (
                <Linkified text={entry.text} />
              )}
            </div>
            <p className="mt-1 text-[11px] text-neutral-400">{formatDate(entry.createdAt)}</p>
          </div>
        ))}

        <form onSubmit={submitEntry} className="space-y-2">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submitEntry();
            }}
            placeholder="Type a note or paste a link…"
            className="w-full"
            disabled={saving}
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-red-600">{error}</span>
            <Button type="submit" disabled={!draft.trim() || saving}>
              {saving ? 'Saving…' : 'Submit'}
            </Button>
          </div>
        </form>
      </section>

      <section className="space-y-3">
        <div className="section-bar">
          <h2>Summary</h2>
          <Button size="sm" variant="outline" onClick={sendSummary} disabled={!summary?.text || sendState.busy} className="normal-case tracking-normal">
            {sendState.busy ? 'Sending…' : 'Send Summary'}
          </Button>
        </div>
        {sendState.message && (
          <p className={`px-3 text-xs ${sendState.error ? 'text-red-600' : 'text-green-700'}`}>{sendState.message}</p>
        )}
        <div className="px-3 text-sm">
          {project.entries.length === 0 ? (
            <p className="text-neutral-500">The summary appears here after the first note.</p>
          ) : (
            <>
              {updating && <p className="mb-2 text-xs text-neutral-500">Updating summary…</p>}
              {summary?.error && <p className="mb-2 text-xs text-red-600">Summary failed: {summary.error}</p>}
              {summary?.text && <div className="whitespace-pre-wrap leading-relaxed">{summary.text}</div>}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
