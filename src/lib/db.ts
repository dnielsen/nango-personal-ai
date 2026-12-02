/**
 * A tiny JSON-file store (data/db.json) so the app runs with zero database setup.
 * Collaborators are NOT stored here — they live in the Google Form (read via Nango).
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export interface Entry {
  id: string;
  text: string;
  createdAt: string;
  /** Set on the meeting-context entry the assistant writes from a calendar event. */
  source?: 'calendar';
}

/** The Google Calendar event linked to a notes page. */
export interface CalendarLink {
  id: string;
  summary: string;
  start: string;
  allDay: boolean;
  htmlLink?: string;
  /** pending while the assistant writes the meeting-context entry. */
  status: 'pending' | 'done' | 'error';
  error?: string;
}

export interface Summary {
  text: string;
  /** How many entries this summary covers. */
  basedOn: number;
  updatedAt: string;
  error?: string;
}

/** A project plus how many collaborators it has (null when the Google Form can't be read). */
export type ProjectWithCount = Project & { collaboratorCount: number | null };

export interface Project {
  id: string;
  title: string;
  createdAt: string;
  entries: Entry[];
  summary: Summary | null;
  calendarEvent?: CalendarLink | null;
}

interface Db {
  projects: Project[];
  /** Cache of scraped page text, keyed by URL. */
  pages: Record<string, string>;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// One write queue for the whole process (globalThis survives Next's per-route bundles).
const g = globalThis as unknown as { __dbQueue?: Promise<unknown> };

async function read(): Promise<Db> {
  try {
    return JSON.parse(await fs.readFile(DB_FILE, 'utf8')) as Db;
  } catch {
    return { projects: [], pages: {} };
  }
}

async function write(db: Db) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2));
  await fs.rename(tmp, DB_FILE);
}

/** Serialize read-modify-write cycles so concurrent requests don't clobber each other. */
function mutate<T>(fn: (db: Db) => T | Promise<T>): Promise<T> {
  const run = (g.__dbQueue ?? Promise.resolve()).then(async () => {
    const db = await read();
    const result = await fn(db);
    await write(db);
    return result;
  });
  g.__dbQueue = run.catch(() => undefined);
  return run;
}

export async function listProjects(): Promise<Project[]> {
  const db = await read();
  return [...db.projects].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await read();
  return db.projects.find((p) => p.id === id) ?? null;
}

export function createProject(): Promise<Project> {
  return mutate((db) => {
    const now = new Date();
    const project: Project = {
      id: randomUUID().slice(0, 8),
      title: `${DEFAULT_PREFIX}${now.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`,
      createdAt: now.toISOString(),
      entries: [],
      summary: null,
    };
    db.projects.push(project);
    return project;
  });
}

const DEFAULT_PREFIX = 'Note — ';

/**
 * Turn the default "Note — <date>" title into "Notes <name> — <date>".
 * Does nothing if someone has already changed the title.
 */
export function applyGeneratedName(projectId: string, name: string): Promise<void> {
  return mutate((db) => {
    const project = db.projects.find((p) => p.id === projectId);
    if (!project?.title.startsWith(DEFAULT_PREFIX)) return;
    project.title = `Notes ${name} — ${project.title.slice(DEFAULT_PREFIX.length)}`;
  });
}

export function renameProject(projectId: string, title: string): Promise<Project | null> {
  return mutate((db) => {
    const project = db.projects.find((p) => p.id === projectId);
    if (!project) return null;
    project.title = title;
    return project;
  });
}

export function setCalendarEvent(projectId: string, link: CalendarLink): Promise<void> {
  return mutate((db) => {
    const project = db.projects.find((p) => p.id === projectId);
    if (project) project.calendarEvent = link;
  });
}

/** Update the linked event's status, unless a different event has been chosen since. */
export function updateCalendarStatus(projectId: string, eventId: string, patch: Pick<CalendarLink, 'status' | 'error'>): Promise<void> {
  return mutate((db) => {
    const project = db.projects.find((p) => p.id === projectId);
    if (project?.calendarEvent?.id === eventId) Object.assign(project.calendarEvent, patch);
  });
}

/** Put the meeting-context entry first, replacing an earlier one from another event. */
export function upsertCalendarEntry(projectId: string, text: string): Promise<void> {
  return mutate((db) => {
    const project = db.projects.find((p) => p.id === projectId);
    if (!project) return;
    project.entries = [
      { id: randomUUID(), text, createdAt: new Date().toISOString(), source: 'calendar' },
      ...project.entries.filter((e) => e.source !== 'calendar'),
    ];
  });
}

export function addEntry(projectId: string, text: string): Promise<Entry | null> {
  return mutate((db) => {
    const project = db.projects.find((p) => p.id === projectId);
    if (!project) return null;
    const entry: Entry = { id: randomUUID(), text, createdAt: new Date().toISOString() };
    project.entries.push(entry);
    return entry;
  });
}

/** Save a summary unless a newer one (covering more entries) already landed. */
export function saveSummary(projectId: string, summary: Summary): Promise<void> {
  return mutate((db) => {
    const project = db.projects.find((p) => p.id === projectId);
    if (!project) return;
    if (project.summary && project.summary.basedOn > summary.basedOn) return;
    project.summary = summary;
  });
}

export async function getCachedPage(url: string): Promise<string | undefined> {
  return (await read()).pages[url];
}

export function cachePage(url: string, text: string): Promise<void> {
  return mutate((db) => {
    db.pages[url] = text;
  });
}
