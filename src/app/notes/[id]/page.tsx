import { notFound } from 'next/navigation';
import { getProject } from '@/lib/db';
import { getCollaboratorCounts } from '@/lib/google-form';
import { ProjectView } from '@/components/ProjectView';

export const dynamic = 'force-dynamic';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getProject(id);
  if (!project) notFound();
  const counts = await getCollaboratorCounts();
  return <ProjectView initial={{ ...project, collaboratorCount: counts ? (counts.get(project.id) ?? 0) : null }} />;
}
