import { View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useTheme } from '../theme';

const people = {
  dana: { skin: '#C98F6B', hair: '#3A241B', shirt: '#33544B', long: true },
  luis: { skin: '#A86F4C', hair: '#1D1715', shirt: '#7B4B2A', long: false },
  ruth: { skin: '#E8BE9F', hair: '#B9B4AC', shirt: '#4A5673', long: true },
  theo: { skin: '#6F4731', hair: '#17110F', shirt: '#8A6A1F', long: false },
} as const;
export type SamplePerson = keyof typeof people;

/** Drawn stand-in for a profile photo. Real profiles use the worker's own photo. */
export function Portrait({ who, size }: { who: SamplePerson; size: number }) {
  const theme = useTheme();
  const p = people[who];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: 'hidden',
        backgroundColor: theme.dark ? '#3A5558' : theme.fill,
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
        {p.long ? <Path d="M27 45c0-19 10-29 23-29s23 10 23 29v27H27Z" fill={p.hair} /> : null}
        <Path d="M10 100c2-20 17-27 40-27s38 7 40 27Z" fill={p.shirt} />
        <Path d="M42 58h16v16c0 5-4 8-8 8s-8-3-8-8Z" fill={p.skin} />
        <G>
          <Circle cx={50} cy={46} r={18} fill={p.skin} />
          <Path
            d={
              p.long
                ? 'M31 46c0-16 8-24 19-24s19 8 19 24c-9-1-16-6-20-13-4 7-10 12-18 13Z'
                : 'M31 45c-1-15 7-23 19-23s20 8 19 23c-2-6-4-10-6-12-8 2-18 2-26 0-2 2-4 6-6 12Z'
            }
            fill={p.hair}
          />
        </G>
      </Svg>
    </View>
  );
}
