import { iconSize, radius, space } from '@illdoit/shared';
import Star from 'lucide-react-native/icons/star';
import { View } from 'react-native';
import { feel } from './haptics';
import { Tap } from './tap';
import { Text } from './text';
import { useTheme } from './theme';

/** Someone's initials on one of the neighborhood's own colors, always the same for the same person. */
export function Avatar({ id, name, size }: { id: string; name: string; size: number }) {
  const theme = useTheme();
  const tones = [theme.map.yard, theme.map.water, theme.map.roof, theme.fill];
  const pick = Array.from(id).reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => (Array.from(word)[0] ?? '').toUpperCase())
    .join('');
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tones[pick % tones.length],
      }}
    >
      <Text kind={size >= 80 ? 'hero' : 'strong'} fixed>
        {initials}
      </Text>
    </View>
  );
}

/** 4.9 from 12 reviews, or New here. */
export function Rating({ stars, reviews }: { stars: number | null; reviews: number }) {
  const theme = useTheme();
  if (stars === null || reviews === 0) {
    return (
      <Text kind="detail" color="muted">
        New here
      </Text>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <Star size={iconSize.inline} color={theme.ink} fill={theme.ink} />
      <Text kind="detailStrong">{stars.toFixed(1)}</Text>
      <Text kind="detail" color="muted">
        ({reviews})
      </Text>
    </View>
  );
}
export const ratingWords = (stars: number | null, reviews: number) =>
  stars === null || reviews === 0
    ? 'new here'
    : `${stars.toFixed(1)} stars from ${reviews} review${reviews === 1 ? '' : 's'}`;

const meanings = ['Bad', 'Poor', 'Fine', 'Good', 'Great'];

export function StarPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (stars: number) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: space.xs, alignItems: 'center' }}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Stars"
        style={{ flexDirection: 'row' }}
      >
        {meanings.map((meaning, i) => (
          <Tap
            key={meaning}
            role="radio"
            label={`${i + 1} star${i ? 's' : ''}, ${meaning}`}
            state={{ checked: value === i + 1 }}
            onPress={() => {
              feel('select');
              onChange(i + 1);
            }}
            style={{ alignItems: 'center', justifyContent: 'center', width: 56 }}
          >
            <Star
              size={36}
              color={i < value ? theme.accent : theme.edge}
              fill={i < value ? theme.accent : 'none'}
            />
          </Tap>
        ))}
      </View>
      <Text kind="strong" color={value ? 'ink' : 'muted'}>
        {meanings[value - 1] ?? 'Tap a star'}
      </Text>
    </View>
  );
}
