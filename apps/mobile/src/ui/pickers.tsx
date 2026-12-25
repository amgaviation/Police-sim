import { radius, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Camera from 'lucide-react-native/icons/camera';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Play from 'lucide-react-native/icons/play';
import Video from 'lucide-react-native/icons/video';
import ImageIcon from 'lucide-react-native/icons/image';
import X from 'lucide-react-native/icons/x';
import { useState } from 'react';
import { Image, View } from 'react-native';
import {
  addDays,
  at,
  dayOf,
  daysBetween,
  monthDay,
  spokenDay,
  weekday,
  type Day,
} from '@/lib/time';
import { explain } from '@/lib/problems';
import { photoUri, videoParts } from '@/lib/photo-files';
import { pickPhotos } from '@/lib/photos';
import { Button, Choice, Choices, IconButton } from './controls';
import { Tap } from './tap';
import { Text } from './text';
import { useTheme } from './theme';

const furthest = 179;

/** A week of days at a time, so any day is a tap or two away and nothing opens over the form. */
export function DayPicker({
  day,
  zone,
  onChange,
}: {
  day: Day;
  /** Whose clock says what today is. */
  zone?: string | undefined;
  onChange: (day: Day) => void;
}) {
  const today = dayOf(new Date(), zone);
  const [week, setWeek] = useState(() => Math.max(0, Math.floor(daysBetween(today, day) / 7)));
  const first = addDays(today, week * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i)).filter(
    (d) => daysBetween(today, d) <= furthest,
  );
  const span = `${monthDay(at(first, 12))} to ${monthDay(at(days.at(-1) ?? first, 12))}`;
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text kind="detail" color="muted" announce={week ? span : undefined}>
          {span}
        </Text>
        <View style={{ flexDirection: 'row' }}>
          <IconButton
            icon={ChevronLeft}
            label="Earlier week"
            disabled={week === 0}
            onPress={() => setWeek(week - 1)}
          />
          <IconButton
            icon={ChevronRight}
            label="Later week"
            disabled={(week + 1) * 7 > furthest}
            onPress={() => setWeek(week + 1)}
          />
        </View>
      </View>
      <Choices label="Day">
        {days.map((d) => (
          <Choice
            key={d}
            caption={d === today ? 'Today' : weekday(at(d, 12))}
            label={String(at(d, 12).getDate())}
            say={d === today ? 'Today' : spokenDay(d)}
            selected={d === day}
            onPress={() => onChange(d)}
            basis={78}
          />
        ))}
      </Choices>
    </View>
  );
}

export interface LocalPhoto {
  id: string;
  uri: string;
  video: string | null;
}

/** Photos still on this phone. Any the phone has since cleared are left out. */
export const localPhotos = (ids: string[]): LocalPhoto[] =>
  ids.flatMap((id) => {
    const uri = photoUri(id);
    return uri ? [{ id, uri, video: videoParts(id)?.uri ?? null }] : [];
  });

const nameOf = (photo: LocalPhoto, i: number, all: number) =>
  `${photo.video ? 'Video' : 'Photo'} ${i + 1} of ${all}`;

export function Thumb({ photo, size = 104 }: { photo: LocalPhoto; size?: number }) {
  const theme = useTheme();
  return (
    <View>
      <Image
        source={{ uri: photo.uri }}
        style={{ width: size, height: size, borderRadius: radius.m, backgroundColor: theme.fill }}
      />
      {photo.video ? (
        <View
          style={{
            position: 'absolute',
            left: space.xs,
            bottom: space.xs,
            padding: space.xs,
            borderRadius: radius.full,
            backgroundColor: theme.raised,
          }}
        >
          <Play size={16} color={theme.ink} fill={theme.ink} />
        </View>
      ) : null}
    </View>
  );
}

export function Photos({
  photos,
  onRemove,
  job,
}: {
  photos: LocalPhoto[];
  /** Left out when photos can't be removed. */
  onRemove?: (id: string) => void;
  /** The job they are on, so a tap shows one large. Left out while they are still on this phone. */
  job?: string;
}) {
  const theme = useTheme();
  const router = useRouter();
  if (photos.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {photos.map((photo, i) => (
        <View key={photo.id}>
          {job ? (
            <Tap
              label={nameOf(photo, i, photos.length)}
              onPress={() =>
                router.push({ pathname: '/look/[job]', params: { job, at: photo.id } })
              }
              style={{ borderRadius: radius.m, overflow: 'hidden' }}
            >
              <Thumb photo={photo} />
            </Tap>
          ) : (
            <View accessible accessibilityLabel={nameOf(photo, i, photos.length)}>
              <Thumb photo={photo} />
            </View>
          )}
          {onRemove ? (
            <View
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                borderRadius: radius.full,
                backgroundColor: theme.raised,
              }}
            >
              <IconButton
                icon={X}
                label={`Remove ${photo.video ? 'video' : 'photo'} ${i + 1}`}
                onPress={() => onRemove(photo.id)}
              />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Ways to add a photo or video, and what went wrong if one fails. */
export function AddPhotos({
  room,
  onPicked,
  busy = false,
}: {
  /** How many more fit. */
  room: number;
  onPicked: (ids: string[]) => void;
  busy?: boolean;
}) {
  const [problem, setProblem] = useState<string>();
  const add = async (from: 'camera' | 'video' | 'library') => {
    setProblem(undefined);
    try {
      const ids = await pickPhotos(from, room);
      if (ids.length > 0) onPicked(ids);
    } catch (error) {
      setProblem(explain(error));
    }
  };
  if (room <= 0) {
    return (
      <Text kind="detail" color="muted">
        That’s the most a job can have.
      </Text>
    );
  }
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          <Button
            small
            kind="secondary"
            icon={Camera}
            label="Photo"
            disabled={busy}
            onPress={() => void add('camera')}
          />
        </View>
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          <Button
            small
            kind="secondary"
            icon={Video}
            label="Video"
            disabled={busy}
            onPress={() => void add('video')}
          />
        </View>
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          <Button
            small
            kind="secondary"
            icon={ImageIcon}
            label="Pick"
            disabled={busy}
            onPress={() => void add('library')}
          />
        </View>
      </View>
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}
