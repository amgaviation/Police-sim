import type { Question } from '@illdoit/shared';
import { space } from '@illdoit/shared';
import { useWindowDimensions, View } from 'react-native';
import type { Answers } from '@/lib/jobs';
import { Choice, Choices, TextField } from '@/ui/controls';
import { LotPlan, type LotPart } from '@/ui/drawings/lot-plan';
import { feel } from '@/ui/haptics';
import { Text } from '@/ui/text';

/** Yard questions get a drawing to tap as well as the list. */
const yard: Record<string, LotPart> = {
  'Front yard': 'front',
  'Back yard': 'back',
  'Side yards': 'sides',
};

export function Questions({
  questions,
  answers,
  onChange,
}: {
  questions: Question[];
  answers: Answers;
  onChange: (next: Answers) => void;
}) {
  const { height } = useWindowDimensions();
  const set = (id: string, answer: Answers[string] | undefined) => {
    const rest = Object.fromEntries(Object.entries(answers).filter(([key]) => key !== id));
    onChange(answer === undefined ? rest : { ...rest, [id]: answer });
  };
  return questions.map((q) => {
    const answer = answers[q.id];
    if (q.type === 'text' || q.type === 'number') {
      const number = q.type === 'number';
      return (
        <TextField
          key={q.id}
          label={number ? `${q.ask} (${q.unit})` : q.ask}
          value={answer === undefined ? '' : String(answer)}
          onChange={(text) => {
            if (!number) set(q.id, text || undefined);
            else {
              const digits = text.replace(/\D/g, '').slice(0, 6);
              set(q.id, digits ? Number(digits) : undefined);
            }
          }}
          inputMode={number ? 'numeric' : 'text'}
          maxLength={number ? 6 : 200}
          autoCapitalize="sentences"
        />
      );
    }
    const chosen = Array.isArray(answer) ? answer : [];
    const toggle = (option: string) => {
      const next = chosen.includes(option)
        ? chosen.filter((o) => o !== option)
        : [...chosen, option];
      set(q.id, next.length > 0 ? next : undefined);
    };
    const drawn = q.type === 'many' && q.options.every((option) => yard[option]);
    return (
      <View key={q.id} style={{ gap: space.s }}>
        <Text heading kind={drawn ? 'heading' : 'strong'}>
          {q.ask}
        </Text>
        {drawn ? (
          <LotPlan
            selected={new Set(chosen.flatMap((option) => yard[option] ?? []))}
            height={Math.min(280, Math.max(180, height * 0.28))}
            onToggle={(part) => {
              const option = q.options.find((o) => yard[o] === part);
              if (!option) return;
              feel('select');
              toggle(option);
            }}
          />
        ) : null}
        {q.type === 'yes_no' ? (
          <Choices label={q.ask}>
            <Choice
              label="Yes"
              selected={answer === true}
              onPress={() => set(q.id, answer === true ? undefined : true)}
            />
            <Choice
              label="No"
              selected={answer === false}
              onPress={() => set(q.id, answer === false ? undefined : false)}
            />
          </Choices>
        ) : (
          <Choices many={q.type === 'many'} label={q.ask}>
            {q.options.map((option) => (
              <Choice
                key={option}
                label={option}
                selected={q.type === 'many' ? chosen.includes(option) : answer === option}
                onPress={() =>
                  q.type === 'many'
                    ? toggle(option)
                    : set(q.id, answer === option ? undefined : option)
                }
              />
            ))}
          </Choices>
        )}
      </View>
    );
  });
}
