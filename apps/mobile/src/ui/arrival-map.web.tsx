import { radius } from '@illdoit/shared';
import { View } from 'react-native';
import { Way } from './drawings/way';

export function ArrivalMap({ spot }: { spot: { miles: number | null } }) {
  return (
    <View style={{ borderRadius: radius.l, overflow: 'hidden' }}>
      <Way miles={spot.miles} height={180} />
    </View>
  );
}
