import { Pressable, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme } from '../theme';

export type LotPart = 'front' | 'back' | 'sides';

const areas = [
  { part: 'back', x: 14, y: 14, width: 312, height: 66 },
  { part: 'front', x: 14, y: 156, width: 196, height: 56 },
  { part: 'sides', x: 14, y: 90, width: 50, height: 56 },
  { part: 'sides', x: 304, y: 90, width: 22, height: 122 },
] as const;

/** Larger than the drawn parts and never overlapping, so each is at least 44 points at any size. */
const touchAreas = [
  { part: 'back', x: 0, y: 0, width: 340, height: 84 },
  { part: 'front', x: 0, y: 150, width: 230, height: 78 },
  { part: 'sides', x: 0, y: 84, width: 74, height: 66 },
  { part: 'sides', x: 236, y: 84, width: 104, height: 144 },
] as const;

/** The customer's lot from above. Tap a part of the yard to add or remove it. */
export function LotPlan({
  selected,
  onToggle,
  height,
}: {
  selected: ReadonlySet<LotPart>;
  onToggle: (part: LotPart) => void;
  height: number;
}) {
  const theme = useTheme();
  const c = theme.map;
  // Hidden from screen readers: the labelled choices below the plan do the same thing.
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height, maxWidth: '100%', aspectRatio: 340 / 260, alignSelf: 'center' }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 340 260">
        <Rect x={2} y={2} width={336} height={222} rx={14} fill={c.yard} />
        {areas.map(({ part, x, y, width, height: tall }) => {
          const on = selected.has(part);
          return (
            <Rect
              key={`${part}-${x}`}
              x={x}
              y={y}
              width={width}
              height={tall}
              rx={8}
              fill={theme.accent}
              fillOpacity={on ? (theme.dark ? 0.42 : 0.3) : 0}
              stroke={theme.accent}
              strokeWidth={on ? 3 : 1.5}
              strokeDasharray={on ? undefined : '5 5'}
            />
          );
        })}
        <Rect
          x={74}
          y={90}
          width={150}
          height={56}
          rx={5}
          fill={theme.raised}
          stroke={theme.ink}
          strokeWidth={2.5}
        />
        <Path
          d="M74 118h150M112 90l-14 28 14 28M186 90l14 28-14 28"
          stroke={theme.ink}
          strokeWidth={1.5}
          fill="none"
          opacity={0.45}
        />
        <Rect x={236} y={98} width={62} height={126} fill={c.road} />
        <Rect x={236} y={90} width={62} height={48} rx={4} fill={c.roof} />
        <Circle cx={286} cy={46} r={18} fill={theme.accent} fillOpacity={0.55} />
        <Circle cx={40} cy={184} r={13} fill={theme.accent} fillOpacity={0.55} />
        <Rect x={0} y={228} width={340} height={32} fill={c.road} />
        <Path
          d="M8 244h324"
          stroke={theme.muted}
          strokeWidth={2}
          strokeDasharray="14 12"
          opacity={0.5}
        />
      </Svg>
      {touchAreas.map(({ part, x, y, width, height: tall }) => (
        <Pressable
          key={`${part}-${x}`}
          focusable={false}
          tabIndex={-1}
          onPress={() => onToggle(part)}
          style={{
            position: 'absolute',
            left: `${(x / 340) * 100}%`,
            top: `${(y / 260) * 100}%`,
            width: `${(width / 340) * 100}%`,
            height: `${(tall / 260) * 100}%`,
          }}
        />
      ))}
    </View>
  );
}
