import { after, NextResponse } from 'next/server';
import { addMeetingContext } from '@/lib/calendar-agent';
import { firstNonOrganizerAttendee, getEvent } from '@/lib/calendar';
import { getProject, setCalendarEvent } from '@/lib/db';
import { getCollaboratorEmails, submitCollaborator } from '@/lib/google-form';
import { proxyErrorMessage } from '@/lib/nango';

/**
 * Link a calendar event to a notes page:
 *  1. add the first attendee who isn't the organizer to the Google Form,
 *  2. let the assistant write the meeting-context entry (in the background).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  if (project.entries.length > 0) {
    return NextResponse.json({ error: 'A calendar event can only be chosen before any notes are added.' }, { status: 409 });
  }

  const { eventId, pageUrl } = (await req.json()) as { eventId?: string; pageUrl?: string };
  if (!eventId) return NextResponse.json({ error: 'Choose an event.' }, { status: 400 });

  let event;
  try {
    event = await getEvent(eventId);
  } catch (err) {
    return NextResponse.json({ error: proxyErrorMessage(err) }, { status: 502 });
  }

  await setCalendarEvent(id, {
    id: event.id,
    summary: event.summary || '(No title)',
    start: event.start.dateTime ?? event.start.date ?? '',
    allDay: !event.start.dateTime,
    htmlLink: event.htmlLink,
    status: 'pending',
  });

  // Add the first non-organizer attendee as a collaborator (once).
  const attendee = firstNonOrganizerAttendee(event);
  let collaborator: { email: string; added: boolean; error?: string } | null = null;
  if (attendee) {
    try {
      const existing = await getCollaboratorEmails(id);
      if (existing.includes(attendee.toLowerCase())) {
        collaborator = { email: attendee, added: false };
      } else {
        const projectUrl =
          pageUrl && /^https?:\/\//.test(pageUrl) && pageUrl.endsWith(`/notes/${id}`)
            ? pageUrl
            : new URL(`/notes/${id}`, req.headers.get('origin') ?? req.url).toString();
        await submitCollaborator({ email: attendee, projectUrl, projectCreatedAt: project.createdAt });
        collaborator = { email: attendee, added: true };
      }
    } catch (err) {
      console.error('Adding attendee as collaborator failed:', err);
      collaborator = { email: attendee, added: false, error: proxyErrorMessage(err) };
    }
  }

  after(() => addMeetingContext(id, event.id));
  return NextResponse.json({ collaborator });
}
