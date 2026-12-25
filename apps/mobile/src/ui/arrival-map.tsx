import { radius } from '@illdoit/shared';
import { useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import MapView, { Marker, type LatLng } from 'react-native-maps';
import { extra } from '@/lib/backend';
import { Way } from './drawings/way';
import { useTheme } from './theme';

/** Apple's map on iPhone, and Google's on Android when the build has a key for it. */
export function ArrivalMap({
  spot,
  name,
}: {
  spot: {
    lat: number | null;
    lon: number | null;
    door_lat: number | null;
    door_lon: number | null;
    miles: number | null;
  };
  name: string;
}) {
  const { lat, lon, door_lat, door_lon } = spot;
  if (lat === null || lon === null || (Platform.OS === 'android' && !extra.androidMap)) {
    return (
      <View style={{ borderRadius: radius.l, overflow: 'hidden' }}>
        <Way miles={spot.miles} height={180} />
      </View>
    );
  }
  return (
    <Pins
      them={{ latitude: lat, longitude: lon }}
      door={
        door_lat === null || door_lon === null ? null : { latitude: door_lat, longitude: door_lon }
      }
      name={name}
    />
  );
}

function Pins({ them, door, name }: { them: LatLng; door: LatLng | null; name: string }) {
  const theme = useTheme();
  const map = useRef<MapView>(null);
  const fit = () => {
    map.current?.fitToCoordinates(door ? [them, door] : [them], {
      edgePadding: { top: 48, right: 48, bottom: 48, left: 48 },
      animated: false,
    });
  };
  // Keeps both in view as they get closer.
  const last = useRef('');
  useEffect(() => {
    const now = JSON.stringify([them, door]);
    if (now !== last.current) fit();
    last.current = now;
  });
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
