import { after, NextResponse } from 'next/server';
import { addEntry, getProject } from '@/lib/db';
import { nameFromFirstNote, refreshSummary } from '@/lib/summary-agent';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { text } = (await req.json()) as { text?: string };
  if (!text?.trim()) return NextResponse.json({ error: 'The note is empty.' }, { status: 400 });

  const entry = await addEntry(id, text.trim());
  if (!entry) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  // After the response is sent: name the page on its first note, and rebuild the summary.
  // The page picks both up on its next poll.
  const isFirst = (await getProject(id))?.entries[0]?.id === entry.id;
  after(() => Promise.all([isFirst ? nameFromFirstNote(id) : null, refreshSummary(id)]));
  return NextResponse.json(entry, { status: 201 });
}
