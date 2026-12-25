import { palettes, type Palette } from '@illdoit/shared';
import { createContext, use } from 'react';
import { useColorScheme, useWindowDimensions } from 'react-native';

export interface Theme extends Palette {
  dark: boolean;
}

/** Follows the phone's appearance setting. There is no separate switch in the app. */
export function useTheme(): Theme {
  const dark = useColorScheme() === 'dark';
  return { dark, ...palettes[dark ? 'dark' : 'light'] };
}

/** Browsers report no text size setting, so the web preview supplies one here. */
export const PreviewTextScale = createContext(1);

/** The reader's text size, where 1 is standard. Use it to size boxes that hold text. */
export function useTextScale(): number {
  return useWindowDimensions().fontScale * use(PreviewTextScale);
}
