import { NextResponse } from 'next/server';
import { getProject, renameProject } from '@/lib/db';
import { getCollaboratorCounts } from '@/lib/google-form';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const project = await getProject((await params).id);
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  const counts = await getCollaboratorCounts();
  return NextResponse.json({ ...project, collaboratorCount: counts ? (counts.get(project.id) ?? 0) : null });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { title } = (await req.json()) as { title?: string };
  const clean = title?.trim().slice(0, 200);
  if (!clean) return NextResponse.json({ error: 'The title cannot be empty.' }, { status: 400 });
  const project = await renameProject((await params).id, clean);
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  return NextResponse.json(project);
}
