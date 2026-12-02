/** Google Calendar, read through the shared Google (Calendar + Gmail) Nango connection. */
import { getNango, INTEGRATIONS, requireConnectionId } from './nango';

interface ApiAttendee {
  email?: string;
  displayName?: string;
  organizer?: boolean;
  self?: boolean;
  resource?: boolean;
  responseStatus?: string;
}

export interface ApiEvent {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  organizer?: { email?: string; displayName?: string };
  attendees?: ApiAttendee[];
}

export interface EventListItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  allDay: boolean;
  organizer: string | null;
  attendeeCount: number;
}

const HOURS = 12;

async function calendarGet<T>(endpoint: string, params?: Record<string, string>): Promise<T> {
  const res = await getNango().proxy<T>({
    method: 'GET',
    providerConfigKey: INTEGRATIONS.google.key,
    connectionId: await requireConnectionId('google'),
    endpoint,
    params,
    retries: 2,
  });
  return res.data;
}

/** Events on the user's primary calendar from 12 hours ago to 12 hours from now. */
export async function listEventsAroundNow(): Promise<EventListItem[]> {
  const now = Date.now();
  const { items = [] } = await calendarGet<{ items?: ApiEvent[] }>('/calendar/v3/calendars/primary/events', {
    timeMin: new Date(now - HOURS * 3600_000).toISOString(),
    timeMax: new Date(now + HOURS * 3600_000).toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '50',
  });
  return items
    .filter((e) => e.status !== 'cancelled')
    .map((e) => ({
      id: e.id,
      summary: e.summary || '(No title)',
      start: e.start.dateTime ?? e.start.date ?? '',
      end: e.end.dateTime ?? e.end.date ?? '',
      allDay: !e.start.dateTime,
      organizer: e.organizer?.displayName || e.organizer?.email || null,
      attendeeCount: e.attendees?.filter((a) => !a.resource).length ?? 0,
    }));
}

export function getEvent(eventId: string): Promise<ApiEvent> {
  return calendarGet<ApiEvent>(`/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`);
}

/** The first attendee who isn't the organizer (meeting rooms don't count). */
export function firstNonOrganizerAttendee(event: ApiEvent): string | null {
  const organizer = event.organizer?.email?.toLowerCase();
  const attendee = (event.attendees ?? []).find(
    (a) => a.email && !a.organizer && !a.resource && a.email.toLowerCase() !== organizer,
  );
  return attendee?.email ?? null;
}

/** The event as plain data for the assistant to read. */
export function describeEvent(event: ApiEvent) {
  return {
    title: event.summary ?? '(No title)',
    start: event.start.dateTime ?? event.start.date,
    end: event.end.dateTime ?? event.end.date,
    organizer: event.organizer,
    attendees: (event.attendees ?? [])
      .filter((a) => !a.resource)
      .map((a) => ({ email: a.email, name: a.displayName, organizer: Boolean(a.organizer), response: a.responseStatus })),
    location: event.location,
    videoCall: event.hangoutLink,
    // Calendar descriptions can contain HTML.
    description: event.description
      ?.replace(/<br\s*\/?>/gi, '\n')
      .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '$2 ($1)')
      .replace(/<[^>]+>/g, '')
      .trim(),
  };
}
