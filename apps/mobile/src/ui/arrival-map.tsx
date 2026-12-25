import { radius } from '@illdoit/shared';
import { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { extra } from '@/lib/backend';
import { Way } from './drawings/way';
import { useTheme } from './theme';

/** Apple's map on iPhone, and Google's on Android when the build has a key for it. */
export function ArrivalMap({
  spot,
  name,
}: {
  spot: {
    lat: number;
    lon: number;
    door_lat: number | null;
    door_lon: number | null;
    miles: number | null;
  };
  name: string;
}) {
  const theme = useTheme();
  const map = useRef<MapView>(null);
  const { lat, lon, door_lat, door_lon } = spot;
  const them = { latitude: lat, longitude: lon };
  const door =
    door_lat === null || door_lon === null ? null : { latitude: door_lat, longitude: door_lon };
  const fit = () => {
    map.current?.fitToCoordinates(
      [
        { latitude: lat, longitude: lon },
        ...(door_lat === null || door_lon === null
          ? []
          : [{ latitude: door_lat, longitude: door_lon }]),
      ],
      { edgePadding: { top: 48, right: 48, bottom: 48, left: 48 }, animated: false },
    );
  };
  // Keeps both in view as they get closer.
  const last = useRef('');
  useEffect(() => {
    const now = [lat, lon, door_lat, door_lon].join();
    if (now !== last.current) fit();
    last.current = now;
  });
  if (Platform.OS === 'android' && !extra.androidMap) {
    return (
      <View style={{ borderRadius: radius.l, overflow: 'hidden' }}>
        <Way miles={spot.miles} height={180} />
      </View>
    );
  }
  return (
    <View
      style={{ borderRadius: radius.l, overflow: 'hidden' }}
      // The words above say the same, so a screen reader skips the picture.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <MapView
        ref={map}
        style={{ height: 240 }}
        userInterfaceStyle={theme.dark ? 'dark' : 'light'}
        initialRegion={{ ...them, latitudeDelta: 0.1, longitudeDelta: 0.1 }}
        onMapReady={fit}
        pitchEnabled={false}
        rotateEnabled={false}
        toolbarEnabled={false}
      >
        <Marker coordinate={them} title={name} pinColor={theme.accent} />
        {door ? <Marker coordinate={door} title="Your door" /> : null}
      </MapView>
    </View>
  );
}
