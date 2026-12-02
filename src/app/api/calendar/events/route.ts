import { NextResponse } from 'next/server';
import { listEventsAroundNow } from '@/lib/calendar';
import { NotConnectedError, proxyErrorMessage } from '@/lib/nango';

export const dynamic = 'force-dynamic';

/** Meetings from 12 hours ago to 12 hours from now, or { needsConnection } if Google isn't connected. */
export async function GET() {
  try {
    return NextResponse.json({ events: await listEventsAroundNow() });
  } catch (err) {
    if (err instanceof NotConnectedError) return NextResponse.json({ needsConnection: true });
    console.error('List events failed:', err);
    return NextResponse.json({ error: proxyErrorMessage(err) }, { status: 502 });
  }
}
