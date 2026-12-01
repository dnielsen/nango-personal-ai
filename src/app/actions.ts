'use server';

import { redirect } from 'next/navigation';
import { createProject } from '@/lib/db';

export async function startProject() {
  const project = await createProject();
  redirect(`/notes/${project.id}`);
}
