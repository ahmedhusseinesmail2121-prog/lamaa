import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { LocateFixed, MapPin, Search } from 'lucide-react-native';
import { Field, IconButton, Row, Txt } from './ui';
import OsmMap from './OsmMap';
import { useToast } from '../context/app';
import { num } from '../lib/format';
import { currentPosition, locationError, reverseGeocode, searchPlaces } from '../lib/geo';
import { radius, shadow, useColors } from '../lib/theme';

/**
 * Choose a point on the map: GPS, search, or move the map under the fixed pin.
 * onMove(lat, lng) fires as soon as the map stops; onResolve(lat, lng, geo) follows with the street names.
 * `initial` is where to open; `autoLocate` asks for the device position first. ref.goTo(lat, lng) moves the pin.
 */
const LocationPicker = forwardRef(function LocationPicker({ initial, autoLocate, onMove, onResolve, onReady, height = 320 }, ref) {
  const c = useColors();
  const toast = useToast();
  const map = useRef(null);
  const timer = useRef();
  const lookup = useRef(0);
  const [locating, setLocating] = useState(false);
  const [accuracy, setAccuracy] = useState(0);
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState(null);
  const [searching, setSearching] = useState(false);

  const goTo = (lat, lng, zoom = 17) => map.current?.goTo(lat, lng, zoom);
  useImperativeHandle(ref, () => ({ goTo }));

  const locate = async () => {
    setLocating(true);
    try {
      const p = await currentPosition();
      setAccuracy(p.accuracy || 0);
      map.current?.showMe(p.latitude, p.longitude, p.accuracy);
      goTo(p.latitude, p.longitude, p.accuracy > 1000 ? 14 : 17);
    } catch (e) { toast.error(locationError(e)); } finally { setLocating(false); }
  };
  useEffect(() => {
    if (initial?.latitude != null) goTo(Number(initial.latitude), Number(initial.longitude), initial.zoom || 17);
    else if (autoLocate) locate();
    return () => { clearTimeout(timer.current); lookup.current = -1; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const center = (lat, lng) => {
    onMove?.(lat, lng);
    clearTimeout(timer.current);
    const turn = ++lookup.current;
    timer.current = setTimeout(async () => {
      const geo = await reverseGeocode(lat, lng).catch(() => null); // names are optional
      if (turn === lookup.current) onResolve?.(lat, lng, geo);
    }, 900);
  };
  const search = async () => {
    if (query.trim().length < 3 || searching) return;
    setSearching(true);
    try { setPlaces(await searchPlaces(query.trim())); }
    catch { toast.error('البحث مش شغال دلوقتي، حرّك الخريطة بإيدك.'); } finally { setSearching(false); }
  };
  const choose = (p) => { setPlaces(null); setQuery(p.title); setAccuracy(0); goTo(p.latitude, p.longitude); };

  return <View>
    <View style={{ paddingBottom: 12 }}>
      <Row gap={8}>
        <Field icon={Search} placeholder="دوّر على شارع أو مكان" value={query} onChangeText={(v) => { setQuery(v); setPlaces(null); }} onSubmitEditing={search} returnKeyType="search" style={{ flex: 1, marginBottom: 0 }} />
        {searching ? <View style={{ width: 54, height: 54, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={c.tomato} /></View>
          : <IconButton icon={Search} label="دوّر" onPress={search} color="#fff" style={{ width: 54, height: 54, borderRadius: radius.md, backgroundColor: c.tomato, borderWidth: 0 }} />}
      </Row>
      {places && <View style={[{ marginTop: 8, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface }, shadow.md]}>
        {!places.length && <Txt muted center size={13} style={{ padding: 14 }}>مفيش نتايج. جرّب اسم الشارع مع المنطقة.</Txt>}
        {places.map((p, i) => <Pressable key={p.id} onPress={() => choose(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
          <MapPin size={18} color={c.tomato} /><View style={{ flex: 1 }}><Txt weight="semibold" size={14} lines={1}>{p.title}</Txt><Txt muted size={12} lines={1}>{p.sub}</Txt></View></Pressable>)}
      </View>}
    </View>
    <View style={{ height, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: c.line }}>
      <OsmMap ref={map} mode="pick" zoom={12} onCenter={center} onReady={onReady} style={{ flex: 1 }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ marginBottom: 34 }}><MapPin size={38} color={c.tomato} fill={c.tomato50} strokeWidth={2.4} /></View></View>
      <Pressable onPress={locate} disabled={locating} accessibilityRole="button" accessibilityLabel="حدد مكاني"
        style={[{ position: 'absolute', bottom: 22, right: 10, height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: c.surface, flexDirection: 'row', alignItems: 'center', gap: 8 }, shadow.lg]}>
        {locating ? <ActivityIndicator color={c.tomato} /> : <LocateFixed size={19} color={c.tomato} />}<Txt weight="semibold" size={13.5}>حدد مكاني</Txt></Pressable>
    </View>
    {accuracy > 150 && <Txt size={12.5} muted style={{ marginTop: 8 }}>موقعك الحالي تقريبي (في حدود {num(Math.round(accuracy))} متر). ظبط الدبوس على مكانك بالظبط.</Txt>}
  </View>;
});
export default LocationPicker;
