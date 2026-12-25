import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme } from '../theme';

/** The road, bent once on the way. The points along it are worked out below. */
const [from, bend1, bend2, to] = [
  [44, 128],
  [140, 150],
  [190, 40],
  [300, 62],
] as const;
const along = (t: number, i: 0 | 1) =>
  (1 - t) ** 3 * from[i] +
  3 * (1 - t) ** 2 * t * bend1[i] +
  3 * (1 - t) * t ** 2 * bend2[i] +
  t ** 3 * to[i];

/** How far along someone is, drawn as a road to the door. Not a map: it shows distance, not streets. */
export function Way({ miles, height }: { miles: number | null; height: number }) {
  const theme = useTheme();
  const c = theme.map;
  // The last mile takes the most room, because that is when people look.
  const t = miles === null ? 0.35 : Math.max(0.03, 1 - Math.min(1, Math.sqrt(miles / 12)));
  const road = `M${from.join(' ')}C${bend1.join(' ')} ${bend2.join(' ')} ${to.join(' ')}`;
  return (
    <Svg
      width="100%"
      height={height}
      viewBox="0 0 380 180"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <Rect width={380} height={180} fill={c.land} />
      {(
        [
          [44, 26],
          [96, 34],
          [206, 104],
          [262, 112],
          [120, 92],
        ] as const
      ).map(([x, y]) => (
        <Rect key={x} x={x} y={y} width={36} height={44} rx={5} fill={c.yard} />
      ))}
      <Path d={road} stroke={c.road} strokeWidth={18} strokeLinecap="round" fill="none" />
      <Rect x={288} y={24} width={48} height={62} rx={5} fill={c.yard} />
      <Rect x={296} y={32} width={32} height={26} rx={3} fill={theme.accent} />
      <Path d="M296 45h32" stroke={theme.onAccent} strokeWidth={1.5} />
      <Circle cx={along(t, 0)} cy={along(t, 1)} r={11} fill={theme.raised} />
      <Circle cx={along(t, 0)} cy={along(t, 1)} r={8} fill={theme.accent} />
    </Svg>
  );
}
