import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { listProjects } from '@/lib/db';
import { getCollaboratorCounts } from '@/lib/google-form';
import { formatDate } from '@/lib/utils';
import { startProject } from './actions';

export const dynamic = 'force-dynamic';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default async function Home() {
  const [projects, counts] = await Promise.all([listProjects(), getCollaboratorCounts()]);

  return (
    <div className="space-y-8">
      <section className="rounded-lg border border-neutral-200 bg-brand-light/50 px-6 py-10 text-center">
        <h1 className="text-2xl font-semibold">Take meeting notes together</h1>
        <p className="mx-auto mt-2 max-w-lg text-sm text-neutral-600">
          Start a page, share the link, and everyone adds notes and links
          <br />
          The summary writes itself
        </p>
        <form action={startProject} className="mt-6">
          <Button size="lg" type="submit">
            Get Started
          </Button>
        </form>
      </section>

      <section>
        <h2 className="section-bar">Notes</h2>
        {projects.length === 0 ? (
          <p className="px-3 py-4 text-sm text-neutral-500">No notes yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {projects.map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-4 px-3 py-2 text-sm">
                <Link href={`/notes/${p.id}`} className="link">
                  {p.title}
                </Link>
                <span className="shrink-0 text-xs text-neutral-500">
                  {formatDate(p.entries.at(-1)?.createdAt ?? p.createdAt)} · {p.entries.length} {p.entries.length === 1 ? 'note' : 'notes'}
                  {counts && <> · {plural(counts.get(p.id) ?? 0, 'collaborator')}</>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
