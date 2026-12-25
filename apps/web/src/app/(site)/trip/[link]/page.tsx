import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';
import { guest } from '@/lib/backend';

// The link itself is the key, so nothing it touches should pass it on.
export const metadata: Metadata = {
  title: 'A shared job',
  robots: { index: false },
  referrer: 'no-referrer',
};
const now: Record<string, string> = {
  booked: 'Booked',
  en_route: 'On the way',
  in_progress: 'Working now',
  submitted: 'Finished',
  completed: 'Finished',
  disputed: 'Finished',
  cancelled: 'Cancelled',
};

export default async function TripPage({ params }: { params: Promise<{ link: string }> }) {
  const { link } = await params;
  const { data, error } = await guest().rpc('shared_trip', { link });
  if (error) throw new Error(`shared_trip: ${error.code}`);
  const [trip] = data;
  if (!trip) {
    return (
      <>
        <h1>This link has ended</h1>
        <p>
          Links stop working a few hours after the job, or when the person who sent it stops
          sharing. If you’re worried about them, call them. If they may be in danger, call 911.
        </p>
      </>
    );
  }
  const at = (time: string) =>
    new Date(time).toLocaleString('en-US', {
      weekday: 'long',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: trip.time_zone,
      timeZoneName: 'short',
    });
  const live = ['booked', 'en_route', 'in_progress'].includes(trip.state);
  return (
    <>
      {live ? <meta httpEquiv="refresh" content="60" /> : null}
      <p className="state">{now[trip.state] ?? 'Ended'}</p>
      <h1>
        {trip.from_name} is on a job with {trip.with_name}
      </h1>
      <p>
        {trip.title} in {trip.city}, {trip.in_state}
      </p>
      {trip.starts_at ? (
        <p>
          {at(trip.starts_at)}
          {trip.ends_at ? `, until about ${at(trip.ends_at)}` : ''}
        </p>
      ) : null}
      <p className="muted">
        Last change {at(trip.changed_at)}.{live ? ' This page checks again every minute.' : ''}
      </p>
      <p className="notice">
        {identity.name} doesn’t watch jobs live and can’t send help. If you think {trip.from_name}{' '}
        is in danger, <a href="tel:911">call 911</a>.
      </p>
    </>
  );
}
