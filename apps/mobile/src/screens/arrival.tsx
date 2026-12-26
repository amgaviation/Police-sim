import { space } from '@illdoit/shared';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { startSharing, stopSharing, sharingFor } from '@/lib/arrive';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { spotMoved } from '@/lib/changes';
import { useLoad } from '@/lib/load';
import { useNow } from '@/lib/now';
import { count } from '@/lib/words';
import { ArrivalMap } from '@/ui/arrival-map';
import { Button } from '@/ui/controls';
import { Section } from '@/ui/surfaces';
import { Text } from '@/ui/text';

export interface Spot {
  /** Null until they are well away from where they set out, which is often their home. */
  lat: number | null;
  lon: number | null;
  at: string;
  door_lat: number | null;
  door_lon: number | null;
  miles: number | null;
  minutes: number | null;
}

/** For the customer: how far away someone is. */
export function Arrival({ job, name }: { job: string; name: string }) {
  const spot = useLoad(
    `spot:${job}`,
    async () => ((await ask('where_is', { job })) as Spot[])[0] ?? null,
    30_000,
  );
  const { again } = spot;
  useEffect(() => spotMoved.on(again), [again]);
  const now = useNow(15_000);
  const seen = spot.data;
  if (!seen) return null;
  const old = Math.floor((now - Date.parse(seen.at)) / 60_000);
  const far =
    seen.minutes === null
      ? `${name} is on the way`
      : seen.miles !== null && seen.miles < 0.2
        ? `${name} is nearly there`
        : `About ${count(seen.minutes, 'minute')} away`;
  return (
    <View style={{ gap: space.s }}>
      <View accessible accessibilityLiveRegion="polite">
        <Text heading kind="heading">
          {far}
        </Text>
        <Text kind="detail" color="muted">
          {seen.miles === null ? '' : `${count(seen.miles, 'mile')} in a straight line. `}
          {old < 1 ? 'Updated just now' : `Updated ${count(old, 'minute')} ago`}
        </Text>
      </View>
      <ArrivalMap spot={seen} name={name} />
      <Text kind="detail" color="muted">
        The time is a rough guess from the distance. You stop seeing {name} here once they start.
      </Text>
    </View>
  );
}

/** Ends sharing on this phone as soon as the trip is over, without waiting for the next move. */
export function useStopSharing(job: string, state: string) {
  useEffect(() => {
    if (state === 'en_route') return;
    void sharingFor().then((id) => (id === job ? stopSharing() : undefined));
  }, [job, state]);
}

/** For the worker: showing the customer how far they are is their own choice, each time. */
export function ShareArrival({ job, name }: { job: string; name: string }) {
  const { act, busy, problem } = useAct();
  const [on, setOn] = useState<boolean>();
  const look = useCallback(() => void sharingFor().then((id) => setOn(id === job)), [job]);
  useEffect(look, [look]);
  if (on === undefined) return null;
  return (
    <Section
      title={on ? `${name} can see how far you are` : `Show ${name} how far you are?`}
      detail={
        on
          ? 'It stops by itself when you start the job.'
          : 'Only while you’re on the way to this job. It stops when you start, and then we delete it. If you start from miles away, our team is told how far.'
      }
    >
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      <Button
        small
        kind="secondary"
        label={on ? 'Stop showing it' : 'Show them'}
        busy={Boolean(busy)}
        onPress={() => void act('share', () => (on ? stopSharing() : startSharing(job))).then(look)}
      />
    </Section>
  );
}
