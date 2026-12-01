import { NextResponse } from 'next/server';
import { getProject } from '@/lib/db';
import { sendEmail } from '@/lib/gmail';
import { getCollaboratorEmails } from '@/lib/google-form';
import { proxyErrorMessage } from '@/lib/nango';

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  if (!project.summary?.text) return NextResponse.json({ error: 'There is no summary to send yet.' }, { status: 400 });

  try {
    const emails = await getCollaboratorEmails(id);
    if (emails.length === 0) {
      return NextResponse.json({ error: 'No collaborators found for this project. Use "Add Collaborator" first.' }, { status: 400 });
    }
    // Link back to the page the button was clicked on.
    const { pageUrl } = (await req.json().catch(() => ({}))) as { pageUrl?: string };
    const link =
      pageUrl && /^https?:\/\//.test(pageUrl) && pageUrl.endsWith(`/notes/${id}`)
        ? pageUrl
        : new URL(`/notes/${id}`, req.headers.get('origin') ?? req.url).toString();
    const invite = 'To see these notes and add your own, visit';

    await sendEmail({
      to: emails,
      subject: `Summary: ${project.title}`,
      text: `${project.summary.text}\n\n${invite} ${link}.`,
      html:
        `<div style="white-space:pre-wrap;font-family:sans-serif;font-size:14px">${escapeHtml(project.summary.text)}</div>` +
        `<p style="font-family:sans-serif;font-size:14px">${invite} <a href="${escapeHtml(link)}">${escapeHtml(link)}</a>.</p>`,
    });
    return NextResponse.json({ sentTo: emails });
  } catch (err) {
    console.error('Send summary failed:', err);
    return NextResponse.json({ error: proxyErrorMessage(err) }, { status: 502 });
  }
}
