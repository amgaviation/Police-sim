import { iconSize, space, type Question } from '@illdoit/shared';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { backend } from '@/lib/backend';
import { explain } from '@/lib/problems';
import { column, Message, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';

interface Service {
  name: string;
  tier: number;
  pricing: string[];
  questions: Question[];
  photos: string[];
}
const priced: Record<string, string> = {
  fixed: 'one price',
  hourly: 'by the hour',
  per_visit: 'per visit',
  offers: 'open to offers',
};
const checks: Record<number, string> = {
  1: 'Only people whose ID we’ve checked can take this job.',
  2: 'Only people who’ve passed an ID and a background check can take this job.',
  3: 'Only people who’ve passed ID and background checks can take this job. Where your state requires a license, we check that too.',
  4: 'Only people who’ve passed ID and background checks can take this job.',
};
const listed = new Intl.ListFormat('en-US', { type: 'disjunction' });

export function ServiceScreen({ id }: { id: string }) {
  const theme = useTheme();
  const [service, setService] = useState<Service | null>();
  const [problem, setProblem] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    void backend
      .from('services')
      .select('name, tier, pricing, questions, photos')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!current) return;
        setProblem(error ? explain(error) : undefined);
        if (!error) setService(data as Service | null);
      });
    return () => {
      current = false;
    };
  }, [id, attempt]);

  return (
    <ScrollView
      style={{ backgroundColor: theme.bg }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.xl }}
    >
      <View style={[column, { gap: space.xl }]}>
        {problem ? (
          <Message
            announce
            title="We can’t load this job"
            detail={problem}
            action={{ label: 'Try again', onPress: () => setAttempt((n) => n + 1) }}
          />
        ) : service === undefined ? (
          <SkeletonRows count={4} label="Loading the job" />
        ) : service === null ? (
          <Message
            title="This job isn’t offered"
            detail="Go back and search for something close to it."
          />
        ) : (
          <>
            <View style={{ gap: space.xs }}>
              <Text heading kind="hero">
                {service.name}
              </Text>
              <Text color="muted">
                {`Priced ${listed.format(service.pricing.map((p) => priced[p] ?? p))}.`}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: space.s }}>
              <ShieldCheck size={iconSize.control} color={theme.accent} />
              <Text style={{ flex: 1 }}>{checks[service.tier]}</Text>
            </View>
            <View style={{ gap: space.s }}>
              <Text heading kind="heading">
                What you’ll be asked
              </Text>
              {service.questions.map((q) => (
                <Text key={q.id}>{q.ask}</Text>
              ))}
            </View>
            <View style={{ gap: space.s }}>
              <Text heading kind="heading">
                Photos that help
              </Text>
              {service.photos.map((p) => (
                <Text key={p}>{p}</Text>
              ))}
            </View>
          </>
        )}
      </View>
    </ScrollView>
  );
}
