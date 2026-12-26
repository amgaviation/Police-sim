import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useTheme } from '../theme';

const lots = [
  [22, 26],
  [78, 20],
  [134, 28],
  [246, 22],
  [304, 30],
  [360, 20],
  [22, 128],
  [80, 136],
  [136, 126],
  [246, 134],
  [304, 128],
  [362, 136],
  [24, 246],
  [80, 240],
  [246, 246],
  [304, 240],
  [360, 248],
  [24, 342],
  [82, 350],
  [138, 342],
  [248, 348],
  [306, 342],
  [362, 350],
] as const;

/** A drawn neighborhood. It is never a real map and never marks a real address. */
export function Street({ height, ring }: { height: number; ring?: boolean }) {
  const theme = useTheme();
  const c = theme.map;
  return (
    <Svg
      width="100%"
      height={height}
      viewBox={`0 0 400 ${height}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
    >
      <Rect width={400} height={height} fill={c.land} />
      <Path d="M-10 410C80 380 120 430 200 412s130-40 220-6v80H-10Z" fill={c.water} />
      {lots.map(([x, y]) => (
        <G key={`${x}-${y}`}>
          <Rect x={x - 8} y={y - 8} width={48} height={62} rx={5} fill={c.yard} />
          <Rect x={x} y={y} width={28} height={24} rx={3} fill={c.roof} />
          <Path d={`M${x} ${y + 12}h28`} stroke={c.yard} strokeWidth={1.5} />
        </G>
      ))}
      <Path
        d="M-10 100C90 92 300 112 410 98M-10 212C120 222 280 204 410 216M206 -10C200 120 214 250 204 420"
        stroke={c.road}
        strokeWidth={20}
        fill="none"
      />
      <Path
        d="M-10 318C90 326 150 312 204 316S330 326 410 314"
        stroke={c.road}
        strokeWidth={14}
        fill="none"
      />
      {ring ? (
        <Circle
          cx={206}
          cy={150}
          r={112}
          fill={theme.accent}
          fillOpacity={0.13}
          stroke={theme.accent}
          strokeWidth={2.5}
        />
      ) : null}
    </Svg>
  );
}
