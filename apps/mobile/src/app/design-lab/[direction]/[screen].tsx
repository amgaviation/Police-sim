import { AtkinsonHyperlegibleNext_400Regular } from '@expo-google-fonts/atkinson-hyperlegible-next/400Regular';
import { AtkinsonHyperlegibleNext_700Bold } from '@expo-google-fonts/atkinson-hyperlegible-next/700Bold';
import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_700Bold } from '@expo-google-fonts/barlow/700Bold';
import { BarlowCondensed_800ExtraBold } from '@expo-google-fonts/barlow-condensed/800ExtraBold';
import { FamiljenGrotesk_700Bold } from '@expo-google-fonts/familjen-grotesk/700Bold';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Gabarito_700Bold } from '@expo-google-fonts/gabarito/700Bold';
import { useFonts } from 'expo-font';
import { Redirect, useLocalSearchParams } from 'expo-router';
import type { ComponentType } from 'react';
import { useWindowDimensions } from 'react-native';
import type { ScreenProps, Theme } from '@/design-lab/kit';
import { BlockHome, BlockPost, BlockWorker, theBlock } from '@/design-lab/the-block';
import { OrderHome, OrderPost, OrderWorker, workOrder } from '@/design-lab/work-order';
import { YardSignHome, YardSignPost, YardSignWorker, yardSign } from '@/design-lab/yard-sign';

interface Direction {
  theme: (dark: boolean) => Theme;
  screens: Partial<Record<string, ComponentType<ScreenProps>>>;
}
const directions: Partial<Record<string, Direction>> = {
  'yard-sign': {
    theme: yardSign,
    screens: { home: YardSignHome, post: YardSignPost, worker: YardSignWorker },
  },
  'the-block': {
    theme: theBlock,
    screens: { home: BlockHome, post: BlockPost, worker: BlockWorker },
  },
  'work-order': {
    theme: workOrder,
    screens: { home: OrderHome, post: OrderPost, worker: OrderWorker },
  },
};

/** Temporary: compares design directions. Removed once the owner picks one. */
export default function DesignLab() {
  const { direction, screen, theme } = useLocalSearchParams<{
    direction: string;
    screen: string;
    theme?: string;
  }>();
  const { height } = useWindowDimensions();
  const [ready] = useFonts({
    AtkinsonHyperlegibleNext_400Regular,
    AtkinsonHyperlegibleNext_700Bold,
    Barlow_500Medium,
    Barlow_700Bold,
    BarlowCondensed_800ExtraBold,
    FamiljenGrotesk_700Bold,
    Figtree_500Medium,
    Figtree_700Bold,
    Gabarito_700Bold,
  });
  const found = directions[direction];
  const Screen = found?.screens[screen];
  if (!found || !Screen) return <Redirect href="/" />;
  if (!ready) return null;
  return <Screen t={found.theme(theme === 'dark')} compact={height < 750} />;
}
