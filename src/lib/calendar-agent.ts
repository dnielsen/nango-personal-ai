/**
 * The meeting assistant: after a calendar event is linked to a notes page, Claude reads the
 * event (and any pages it links to) through Nango-powered tools, then writes the first entry.
 */
import { runAgent, type AgentTool } from './claude';
import { describeEvent, getEvent } from './calendar';
import { getProject, updateCalendarStatus, upsertCalendarEntry } from './db';
import { proxyErrorMessage } from './nango';
import { nameFromFirstNote, pageText, refreshSummary } from './summary-agent';

export async function addMeetingContext(projectId: string, eventId: string): Promise<void> {
  try {
    const project = await getProject(projectId);
    if (!project) return;
    const notes = project.entries.filter((e) => e.source !== 'calendar').map((e, i) => `Note ${i + 1}:\n${e.text}`);

    const tools: AgentTool[] = [
      {
        name: 'get_calendar_event',
        description:
          'Read the Google Calendar event linked to this notes page: title, start and end time, organizer, attendees and their responses, location, video call link and description.',
        input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
        run: async () => JSON.stringify(describeEvent(await getEvent(eventId))),
      },
      {
        name: 'fetch_page',
        description:
          'Read the text of a web page linked from the calendar event or the notes, such as an agenda or a doc. Only use it for links that look relevant to the meeting.',
        input_schema: {
          type: 'object',
          properties: { url: { type: 'string', description: 'The full http(s) URL' } },
          required: ['url'],
          additionalProperties: false,
        },
        run: async (input) => {
          const url = String(input.url ?? '');
          if (!/^https?:\/\//i.test(url)) throw new Error('Only http(s) URLs can be read.');
          return pageText(url);
        },
      },
    ];

    const text = await runAgent({
      task: 'write the meeting context',
      effort: 'low',
      tools,
      system:
        'You are the meeting assistant in NoteParty, a shared notes page for people in the same meeting. ' +
        'A user linked a Google Calendar event to the page. Use your tools to read the event, and any linked page that ' +
        'clearly matters (an agenda or a doc), then write the first entry on the page: a short meeting-context note ' +
        'for everyone taking notes. Write plain text with no Markdown headings or bold, under 150 words. Cover the meeting ' +
        'title and time, who organized it and who is invited, where it happens (room or call link), and its purpose or ' +
        'agenda. If notes already exist, add one line on how they relate to the meeting. Do not invent anything. ' +
        'Reply with only the note.',
      prompt: [
        `Notes page: "${project.title}"`,
        notes.length ? `Notes so far:\n\n${notes.join('\n\n')}` : 'No notes yet.',
        'Read the linked calendar event and write the meeting-context entry.',
      ].join('\n\n'),
    });

    await upsertCalendarEntry(projectId, text);
    await updateCalendarStatus(projectId, eventId, { status: 'done' });
    // The context entry is now the first note: name the page from it (if it still has the
    // default title) and refresh the summary.
    await Promise.all([nameFromFirstNote(projectId), refreshSummary(projectId)]);
  } catch (err) {
    console.error('Meeting context failed:', err);
    await updateCalendarStatus(projectId, eventId, { status: 'error', error: proxyErrorMessage(err) });
  }
}
