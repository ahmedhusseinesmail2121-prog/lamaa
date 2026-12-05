import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Banknote, Store, Landmark } from 'lucide-react-native';
import { Badge, Button, Card, Choice, ErrorBox, Field, Row, Sheet, Txt, useAsync } from './ui';
import { deliveryApi, errorMessage } from '../lib/api';
import { useToast } from '../context/app';
import { money, dateTime } from '../lib/format';
import { useColors } from '../lib/theme';

const STATE = { Pending: 'مستني تأكيد', Confirmed: 'اتأكد', Rejected: 'اترفض' };

/** The courier's cash: how much is on hand, and a two-tap handover to the platform or to a store. */
export function CourierCash({ version, onChange }) {
  const c = useColors();
  const toast = useToast();
  const cash = useAsync(() => deliveryApi.myCash(), [version]);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(() => cash.reload(), 15000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (cash.error) return <ErrorBox message={cash.error} onRetry={cash.reload} />;
  const data = cash.data;
  if (!data) return null;
  const choose = (r) => { setTo(r.restaurantId || ''); setAmount(String(r.max)); };
  const start = () => { choose(data.recipients[0]); setOpen(true); };
  const refresh = () => { cash.reload(); onChange?.(); };
  // Arabic keyboards type Arabic digits and separators.
  const value = Number(amount.replace(/[٠-٩]/g, (x) => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/[٫,]/g, '.')) || 0;
  const send = async () => {
    if (value <= 0) return toast.error('اكتب المبلغ');
    setBusy(true);
    try { await deliveryApi.requestHandover({ amount: value, restaurantId: to || null }); toast.success('اتبعت. خلّي المستلم يدوس «استلمت».'); setOpen(false); refresh(); }
    catch (e) { toast.error(errorMessage(e)); cash.reload(); }
    finally { setBusy(false); }
    return undefined;
  };
  const cancel = async (id) => { try { await deliveryApi.cancelHandover(id); } catch (e) { toast.error(errorMessage(e)); } refresh(); };

  return <Card style={{ marginTop: 12, gap: 10 }}>
    <Row style={{ justifyContent: 'space-between' }}>
      <View><Txt size={12} muted>كاش معاك</Txt><Txt weight="bold" size={22}>{money(data.balance)}</Txt>{data.pending > 0 && <Txt size={12} muted>منهم {money(data.pending)} مستني تأكيد</Txt>}</View>
      <Button size="lg" icon={Banknote} title="سلّم الكاش" disabled={data.available <= 0} onPress={start} />
    </Row>
    {data.history.slice(0, 3).map((h) => <Row key={h.id} gap={8} style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: c.line, paddingTop: 8 }}>
      <View style={{ flex: 1 }}><Txt weight="semibold">{money(h.amount)} ← {h.recipient}</Txt><Txt size={12} muted>{dateTime(h.createdAtUtc)}</Txt></View>
      <Badge>{STATE[h.status] || h.status}</Badge>
      {h.status === 'Pending' && <Button size="sm" variant="ghost" title="إلغاء" onPress={() => cancel(h.id)} />}
    </Row>)}
    <Sheet visible={open} onClose={() => setOpen(false)} title="تسليم كاش" footer={<Button block size="lg" loading={busy} title={`سلّمت ${money(value)}`} onPress={send} />}>
      {data.recipients.map((r) => <Choice key={r.restaurantId || 'platform'} selected={to === (r.restaurantId || '')} onPress={() => choose(r)} icon={r.restaurantId ? Store : Landmark} title={r.name} sub={`لحد ${money(r.max)}`} />)}
      <Txt size={13} muted style={{ marginTop: 10, marginBottom: 6 }}>المبلغ (متكتوب لك الأقصى، غيّره لو هتسلّم جزء)</Txt>
      <Field value={amount} onChangeText={setAmount} keyboardType="decimal-pad" textAlign="center" inputStyle={{ fontSize: 26 }} />
    </Sheet>
  </Card>;
}
