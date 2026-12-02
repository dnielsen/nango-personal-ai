'use client';

import { useCallback, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { EventListItem } from '@/lib/calendar';
import { connectIntegration } from '@/lib/connect-client';

function when(e: EventListItem) {
  if (e.allDay) return 'All day';
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  const start = new Date(e.start);
  const day = start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return `${day}, ${start.toLocaleTimeString('en-US', opts)} – ${new Date(e.end).toLocaleTimeString('en-US', opts)}`;
}

export function ChooseEventDialog({ projectId, onChosen, disabled = false }: { projectId: string; onChosen: () => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<EventListItem[] | null>(null);
  const [needsConnection, setNeedsConnection] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const loadEvents = useCallback(async () => {
    setError(null);
    setEvents(null);
    const res = await fetch('/api/calendar/events', { cache: 'no-store' });
    const body = await res.json();
    if (!res.ok) return setError(body.error ?? 'Could not load your calendar.');
    setNeedsConnection(Boolean(body.needsConnection));
    setEvents(body.events ?? []);
  }, []);

  async function connect() {
    setError(null);
    try {
      await connectIntegration('google', loadEvents);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function choose(event: EventListItem) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/notes/${projectId}/calendar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: event.id, pageUrl: window.location.origin + window.location.pathname }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Could not link the event.');
      const c = body.collaborator as { email: string; added: boolean; error?: string } | null;
      setMessage(
        !c
          ? { text: 'No attendees besides the organizer.' }
          : c.error
            ? { text: `Could not add ${c.email} as a collaborator: ${c.error}`, error: true }
            : { text: c.added ? `Added ${c.email} as a collaborator.` : `${c.email} is already a collaborator.` },
      );
      setOpen(false);
      onChosen();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o) loadEvents();
        }}
      >
        {/* The span carries the tooltip, since disabled buttons don't show one. */}
        <span title={disabled ? 'Only available before any notes are added' : undefined}>
          <DialogTrigger asChild>
            <Button variant="outline" disabled={disabled}>
              Choose Calendar Event
            </Button>
          </DialogTrigger>
        </span>
        <DialogContent className="max-w-lg">
          <DialogTitle>Choose Calendar Event</DialogTitle>
          <DialogDescription className="mt-1">Meetings from 12 hours ago to 12 hours from now.</DialogDescription>
          <div className="mt-4 max-h-[60vh] overflow-y-auto">
            {needsConnection ? (
              <div className="space-y-3 py-4 text-center">
                <p className="text-sm text-neutral-600">Connect your Google account to see your meetings.</p>
                <Button onClick={connect}>Connect Google Calendar</Button>
              </div>
            ) : events === null && !error ? (
              <p className="py-4 text-sm text-neutral-500">Loading your calendar…</p>
            ) : events?.length === 0 ? (
              <p className="py-4 text-sm text-neutral-500">No meetings in this window.</p>
            ) : (
              <ul className="divide-y divide-neutral-100">
                {events?.map((e) => (
                  <li key={e.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => choose(e)}
                      className="w-full rounded px-2 py-2 text-left hover:bg-brand-light/60 disabled:opacity-50"
                    >
                      <p className="text-sm font-medium text-link">{e.summary}</p>
                      <p className="text-xs text-neutral-500">
                        {when(e)}
                        {e.attendeeCount > 0 && ` · ${e.attendeeCount} ${e.attendeeCount === 1 ? 'attendee' : 'attendees'}`}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {error && <p className="py-2 text-xs text-red-600">{error}</p>}
            {busy && <p className="py-2 text-xs text-neutral-500">Linking the event…</p>}
          </div>
        </DialogContent>
      </Dialog>
      {message && <span className={`text-xs ${message.error ? 'text-red-600' : 'text-green-700'}`}>{message.text}</span>}
    </div>
  );
}
