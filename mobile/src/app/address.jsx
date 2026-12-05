import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CircleCheck, MapPin } from 'lucide-react-native';
import { Button, Chip, Field, Notice, Row, Screen, Sheet, Toggle, TopBar, Txt, useAsync } from '../components/ui';
import LocationPicker from '../components/LocationPicker';
import { catalogApi, errorMessage, meApi } from '../lib/api';
import { useArea, useAuth, useToast } from '../context/app';
import { isPhone } from '../lib/format';
import { matchArea } from '../lib/geo';
import { radius, useColors } from '../lib/theme';

const LABELS = ['البيت', 'الشغل', 'تاني'];

/** Add or edit an address: find the spot (GPS, search or moving the map under the pin); street and area fill in. */
export default function AddressScreen() {
  const { id } = useLocalSearchParams();
  const c = useColors();
  const toast = useToast();
  const { user } = useAuth();
  const { area: chosen } = useArea(); // the spot picked on the home screen, if any
  const areas = useAsync(() => catalogApi.areas(), []);
  const [a, setA] = useState({ label: 'البيت', areaId: '', street: '', building: '', floor: '', apartment: '', landmark: '', phone: user?.phoneNumber || '', latitude: null, longitude: null, isDefault: false });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [geo, setGeo] = useState('');
  const [pickArea, setPickArea] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const map = useRef(null);
  const filled = useRef({});
  const areaList = useRef([]);
  useEffect(() => { areaList.current = areas.data || []; }, [areas.data]);

  useEffect(() => {
    if (!id) return;
    meApi.addresses().then((rows) => { const x = rows.find((r) => r.id === id); if (!x) return; setA({ ...x, areaId: x.areaId || '', phone: x.phone || '' }); if (x.latitude != null) map.current?.goTo(Number(x.latitude), Number(x.longitude), 17); }).catch(() => {});
  }, [id]);
  const set = (k) => (v) => setA((x) => ({ ...x, [k]: v }));

  const onMove = (lat, lng) => {
    setA((x) => ({ ...x, latitude: +lat.toFixed(6), longitude: +lng.toFixed(6) }));
    setErrors((e) => ({ ...e, pin: undefined }));
  };
  const onResolve = (lat, lng, r) => {
    setGeo(r?.text || '');
    const area = matchArea(areaList.current, r, lat, lng);
    const found = { street: r?.street, building: r?.building, areaId: area?.id };
    setA((x) => {
      const next = { ...x };
      // Fill empty fields, and refresh the ones we filled before; never overwrite what the user typed.
      for (const [key, value] of Object.entries(found)) {
        if (!x[key] || x[key] === filled.current[key]) { next[key] = value || ''; filled.current[key] = next[key]; }
      }
      return next;
    });
  };

  const save = async () => {
    const e = {};
    if (mapReady && a.latitude == null) e.pin = 'حدد مكان التوصيل على الخريطة';
    if (!a.areaId) e.areaId = 'اختار المنطقة';
    if (a.street.trim().length < 3) e.street = 'اكتب الشارع';
    if (!isPhone(a.phone)) e.phone = 'رقم موبايل مصري من 11 رقم';
    setErrors(e);
    if (Object.values(e).some(Boolean)) { if (e.pin) toast.error(e.pin); return; }
    setBusy(true);
    try {
      const areaName = (areas.data || []).find((x) => x.id === a.areaId)?.name;
      const payload = { ...a, area: areaName, latitude: a.latitude, longitude: a.longitude };
      if (id) await meApi.updateAddress(id, payload); else await meApi.addAddress(payload);
      toast.success('العنوان اتحفظ');
      router.back();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const areaName = (areas.data || []).find((x) => x.id === a.areaId)?.name;

  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <Screen edges={['top']} padded={false} footer={<Button block size="lg" title="احفظ العنوان" loading={busy} onPress={save} />}>
      <TopBar title={id ? 'تعديل العنوان' : 'عنوان جديد'} />
      <View style={{ paddingHorizontal: 16 }}>
        <LocationPicker ref={map} initial={id ? null : chosen} autoLocate={!id} onMove={onMove} onResolve={onResolve} onReady={() => setMapReady(true)} />
      </View>
      <View style={{ padding: 16 }}>
        <Notice icon={a.latitude != null ? CircleCheck : MapPin} tone={a.latitude != null ? 'herb' : errors.pin ? 'chili' : 'saffron'} style={{ marginBottom: 14 }}>
          {a.latitude != null ? `مكان التوصيل: ${geo || 'النقطة اللي تحت الدبوس'}` : errors.pin || 'حرّك الخريطة أو دوس عليها لحد ما الدبوس يبقى على بيتك.'}</Notice>
        <Row gap={8} style={{ marginBottom: 14 }}>{LABELS.map((l) => <Chip key={l} label={l} active={a.label === l} onPress={() => set('label')(l)} />)}</Row>
        <Pressable onPress={() => setPickArea(true)} style={{ marginBottom: 14 }}>
          <Txt weight="medium" size={14} style={{ marginBottom: 6 }}>المنطقة</Txt>
          <View style={{ height: 50, borderWidth: 1.5, borderColor: errors.areaId ? c.chili : c.lineStrong, borderRadius: radius.md, justifyContent: 'center', paddingHorizontal: 14, backgroundColor: c.surface }}>
            <Txt muted={!areaName}>{areaName || 'اختار المنطقة'}</Txt></View>
          {!!errors.areaId && <Txt size={13} color={c.chili} style={{ marginTop: 4 }}>{errors.areaId}</Txt>}
        </Pressable>
        <Field label="الشارع" value={a.street} onChangeText={set('street')} error={errors.street} />
        <Row gap={10}>
          <Field label="العمارة" value={a.building || ''} onChangeText={set('building')} style={{ flex: 1 }} />
          <Field label="الدور" value={a.floor || ''} onChangeText={set('floor')} style={{ flex: 1 }} keyboardType="number-pad" />
          <Field label="الشقة" value={a.apartment || ''} onChangeText={set('apartment')} style={{ flex: 1 }} />
        </Row>
        <Field label="علامة مميزة (اختياري)" value={a.landmark || ''} onChangeText={set('landmark')} placeholder="جنب صيدلية..." />
        <Field label="موبايل للتواصل" value={a.phone} onChangeText={set('phone')} keyboardType="phone-pad" error={errors.phone} placeholder="01xxxxxxxxx" />
        <Toggle value={!!a.isDefault} onChange={set('isDefault')} label="خلّيه العنوان الأساسي" />
      </View>
    </Screen>
    <Sheet visible={pickArea} onClose={() => setPickArea(false)} title="اختار المنطقة" full>
      {(areas.data || []).map((x) => <Pressable key={x.id} onPress={() => { set('areaId')(x.id); setPickArea(false); }} style={{ paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: c.line }}>
        <Txt weight={a.areaId === x.id ? 'bold' : 'regular'}>{x.name}<Txt muted size={13}>  {x.city}</Txt></Txt></Pressable>)}
    </Sheet>
  </View>;
}
