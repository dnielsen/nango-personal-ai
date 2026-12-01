import { NextResponse } from 'next/server';
import { getProject } from '@/lib/db';
import { submitCollaborator } from '@/lib/google-form';
import { proxyErrorMessage } from '@/lib/nango';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  const { email, projectUrl } = (await req.json()) as { email?: string; projectUrl?: string };
  if (!email || !EMAIL_RE.test(email.trim())) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }
  const url = projectUrl?.startsWith('http') && projectUrl.endsWith(`/notes/${id}`) ? projectUrl : new URL(`/notes/${id}`, req.url).toString();

  try {
    await submitCollaborator({ email: email.trim(), projectUrl: url, projectCreatedAt: project.createdAt });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Add collaborator failed:', err);
    return NextResponse.json({ error: proxyErrorMessage(err) }, { status: 502 });
  }
}
