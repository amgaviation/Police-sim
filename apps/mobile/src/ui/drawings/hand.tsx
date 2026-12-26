import Svg, { Path, Rect } from 'react-native-svg';

/** The raised hand. The brand mark: use it once per screen at most. */
export function Hand({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill={color} aria-hidden>
      <Rect x={14} y={8} width={6} height={24} rx={3} />
      <Rect x={21} y={4} width={6} height={28} rx={3} />
      <Rect x={28} y={7} width={6} height={25} rx={3} />
      <Rect x={35} y={13} width={5.6} height={20} rx={2.8} />
      <Path d="M14 25h26.6v6.5C40.600 39 35.200 45 27.500 45 21.500 45 18 42.500 15.200 38.500L6.300 27.700a3.200 3.200 0 0 1 4.800-4.200L14 26.500Z" />
    </Svg>
  );
}
