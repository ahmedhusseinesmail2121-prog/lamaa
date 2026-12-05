import { useCallback } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { Badge, Button, Card, Empty, IconButton, IconTile, Loader, Row, Screen, TopBar, Txt, useAsync } from '../components/ui';
import { errorMessage, meApi } from '../lib/api';
import { confirm, useToast } from '../context/app';

export default function Addresses() {
  const toast = useToast();
  const { data, loading, reload } = useAsync(() => meApi.addresses(), []);
  useFocusEffect(useCallback(() => { reload(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const remove = async (a) => {
    if (!await confirm({ title: 'تمسح العنوان؟', confirmText: 'امسح', danger: true })) return;
    try { await meApi.deleteAddress(a.id); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  return <Screen padded={false} footer={<Button block icon={Plus} title="عنوان جديد" onPress={() => router.push('/address')} />}>
    <TopBar title="عناويني" />
    <View style={{ padding: 16, gap: 12 }}>
      {loading && !data ? <Loader full={false} /> : !data?.length ? <Empty icon="pin" title="مفيش عناوين">ضيف عنوانك عشان الطلب يوصلك بسرعة.</Empty>
        : data.map((a) => <Card key={a.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <IconTile icon={MapPin} />
          <View style={{ flex: 1, gap: 2 }}><Row><Txt weight="bold">{a.label}</Txt>{a.isDefault && <Badge tone="herb">الأساسي</Badge>}</Row>
            <Txt size={13} muted>{[a.area, a.street, a.building && `عمارة ${a.building}`, a.floor && `الدور ${a.floor}`].filter(Boolean).join('، ')}</Txt></View>
          <IconButton icon={Pencil} label="تعديل" size={18} onPress={() => router.push(`/address?id=${a.id}`)} />
          <IconButton icon={Trash2} label="مسح" size={18} onPress={() => remove(a)} />
        </Card>)}
    </View>
  </Screen>;
}
