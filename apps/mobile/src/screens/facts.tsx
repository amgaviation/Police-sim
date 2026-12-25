import { space, type Facts, type factsAbout } from '@illdoit/shared';
import { View } from 'react-native';
import { Choice, Choices, TextField } from '@/ui/controls';
import { Text } from '@/ui/text';

/** The form for what someone saves about a home, a vehicle, or a pet. Every field can stay empty. */
export function FactFields({
  facts,
  fields,
  onChange,
}: {
  facts: Facts;
  fields: ReturnType<typeof factsAbout>;
  onChange: (next: Facts) => void;
}) {
  const set = (key: string, value: Facts[string] | undefined) => {
    const rest = Object.fromEntries(Object.entries(facts).filter(([k]) => k !== key));
    onChange(value === undefined ? rest : { ...rest, [key]: value });
  };
  return fields.map(([key, fact]) => {
    const value = facts[key];
    if (fact.type === 'text' || fact.type === 'number') {
      const number = fact.type === 'number';
      return (
        <TextField
          key={key}
          label={
            fact.unit && !fact.name.toLowerCase().includes(fact.unit)
              ? `${fact.name} (${fact.unit})`
              : fact.name
          }
          value={value === undefined ? '' : String(value)}
          onChange={(text) => {
            if (!number) set(key, text || undefined);
            else {
              const digits = text.replace(/\D/g, '').slice(0, 6);
              set(key, digits ? Number(digits) : undefined);
            }
          }}
          inputMode={number ? 'numeric' : 'text'}
          maxLength={number ? 6 : 200}
          autoCapitalize="sentences"
          {...(key === 'about' ? { lines: 2 } : {})}
        />
      );
    }
    const options: [string, string | boolean][] =
      fact.type === 'yes_no'
        ? [
            ['Yes', true],
            ['No', false],
          ]
        : (fact.options ?? []).map((option) => [option, option]);
    return (
      <View key={key} style={{ gap: space.s }}>
        <Text kind="strong">{fact.name}</Text>
        <Choices label={fact.name}>
          {options.map(([label, option]) => (
            <Choice
              key={label}
              label={label}
              selected={value === option}
              // Another tap clears it.
              onPress={() => set(key, value === option ? undefined : option)}
            />
          ))}
        </Choices>
      </View>
    );
  });
}
