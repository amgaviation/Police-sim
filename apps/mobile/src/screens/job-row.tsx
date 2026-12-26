import { iconSize, radius } from '@illdoit/shared';
import { View } from 'react-native';
import type { Brief } from '@/lib/jobs';
import { clock, windowWords } from '@/lib/time';
import { priceWords, within } from '@/lib/words';
import { Hand } from '@/ui/drawings/hand';
import { ListRow } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

/** An open job, as a worker sees it in a list. */
export function JobRow({ job, onPress }: { job: Brief; onPress: () => void }) {
  const theme = useTheme();
  const price = priceWords(job.price_cents, job.hours);
  const when = job.asap
    ? `Needed now, by ${clock(job.latest, job.time_zone)}`
    : windowWords(job.earliest, job.latest, job.time_zone);
  const note = job.invited ? 'They asked for you' : job.my_offer ? 'You’ve offered' : null;
  return (
    <ListRow
      label={[job.title, note, price, when, `${within(job.miles)}, in ${job.city}`]
        .filter(Boolean)
        .join(', ')}
      leading={
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: radius.m,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: job.invited ? theme.accent : theme.fill,
          }}
        >
          <Hand size={iconSize.control} color={job.invited ? theme.onAccent : theme.ink} />
        </View>
      }
      title={job.title}
      detail={note ? `${note}. ${when}` : when}
      onPress={onPress}
      trailing={
        <View style={{ alignItems: 'flex-end' }}>
          <Text kind="strong">{job.price_cents === null ? 'Offers' : price}</Text>
          <Text kind="detail" color="muted">
            Within {job.miles} mi
          </Text>
        </View>
      }
    />
  );
}
