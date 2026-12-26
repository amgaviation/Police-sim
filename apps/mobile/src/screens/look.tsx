import { space } from '@illdoit/shared';
import { Stack, useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Flag from 'lucide-react-native/icons/flag';
import { useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGate } from '@/lib/gate';
import { useJob, type JobPhoto } from '@/lib/jobs';
import { IconButton } from '@/ui/controls';
import { Message, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';

const what = { job: 'From the job post', before: 'Before', after: 'After' } as const;

function Playing({ uri, label }: { uri: string; label: string }) {
  const player = useVideoPlayer(uri);
  return (
    <VideoView
      player={player}
      style={{ flex: 1 }}
      contentFit="contain"
      nativeControls
      accessibilityLabel={label}
    />
  );
}

/** One photo or video of a job, as large as the screen, with a way to the others. */
export function LookScreen({ job, first }: { job: string; first: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { me } = useGate();
  const { data, problem, again } = useJob(job, me);
  const [at, setAt] = useState(first);
  const photos = data?.photos ?? [];
  const i = Math.max(
    0,
    photos.findIndex((p) => p.id === at),
  );
  const photo: JobPhoto | undefined = photos[i];
  const go = (to: number) => {
    const next = photos[to];
    if (next) setAt(next.id);
  };
  const noun = photo?.video ? 'Video' : 'Photo';
  const name = `${noun} ${i + 1} of ${photos.length}`;
  return (
    <View style={{ flex: 1, paddingBottom: insets.bottom }}>
      <Stack.Screen options={{ title: photo ? what[photo.kind] : '' }} />
      {photo ? (
        <>
          {photo.video ? (
            <Playing key={photo.id} uri={photo.video} label={name} />
          ) : (
            <ScrollView
              key={photo.id}
              style={{ flex: 1 }}
              contentContainerStyle={{ flexGrow: 1 }}
              // Pinching is only offered on iPhones.
              maximumZoomScale={4}
              centerContent
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
            >
              <Image
                source={{ uri: photo.uri }}
                resizeMode="contain"
                accessible
                accessibilityLabel={name}
                style={{ flex: 1 }}
              />
            </ScrollView>
          )}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: space.s,
            }}
          >
            <IconButton
              icon={ChevronLeft}
              label="The one before"
              disabled={i === 0}
              onPress={() => go(i - 1)}
            />
            <Text kind="detail" color="muted" announce={name}>
              {photo.held ? 'Being checked. Only you see it.' : name}
            </Text>
            <View style={{ flexDirection: 'row' }}>
              {photo.mine ? null : (
                <IconButton
                  icon={Flag}
                  label={`Report this ${noun.toLowerCase()}`}
                  onPress={() =>
                    router.push({
                      pathname: '/report',
                      params: { about: 'photo', job, item: photo.id },
                    })
                  }
                />
              )}
              <IconButton
                icon={ChevronRight}
                label="The next one"
                disabled={i >= photos.length - 1}
                onPress={() => go(i + 1)}
              />
            </View>
          </View>
        </>
      ) : (
        <View style={{ padding: space.m }}>
          {problem ? (
            <Message
              title="We can’t load this"
              detail={problem}
              action={{ label: 'Try again', onPress: again }}
            />
          ) : data ? (
            <Message title="Nothing here" detail="It may have been taken down." />
          ) : (
            <SkeletonRows count={3} label="Loading" />
          )}
        </View>
      )}
    </View>
  );
}
