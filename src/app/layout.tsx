import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'NoteParty',
  description: 'Shared meeting notes with an automatic summary.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-neutral-200">
          <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
            <Link href="/" aria-label="NoteParty home">
              {/* Fixed display size (the file is 960×270) so the logo never stretches, even if CSS is missing. */}
              <Image src="/noteparty-logo.png" alt="NoteParty" width={156} height={44} priority style={{ width: 156, height: 44 }} />
            </Link>
            <Link href="/setup" className="link text-sm">
              setup
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
