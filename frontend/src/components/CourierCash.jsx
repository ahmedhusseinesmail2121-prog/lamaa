import { useEffect, useState } from 'react';
import { Banknote } from 'lucide-react';
import { deliveryApi, errorMessage } from '../services/api';
import { useToast } from '../context/AppProviders';
import { Badge, Field, Modal, Spinner, useAsync } from './ui';
import { money, timeAgo } from '../lib/format';

const STATE = { Pending: ['مستني تأكيد', 'saffron'], Confirmed: ['اتأكد', 'herb'], Rejected: ['اترفض', 'muted'] };

/** The courier's cash: how much is on hand, and a two-tap handover to the platform or to a store. */
export default function CourierCash({ version, onChange }) {
  const toast = useToast();
  const cash = useAsync(() => deliveryApi.myCash(), [version]);
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(() => cash.reload(), 15000); return () => clearInterval(t); }, []);

  if (cash.error) return <p className="error-box">{cash.error}</p>;
  const c = cash.data;
  if (!c) return null;
  const choose = (r) => { setTo(r.restaurantId || ''); setAmount(String(r.max)); };
  const start = () => { choose(c.recipients[0]); setOpen(true); };
  const refresh = () => { cash.reload(); onChange?.(); };
  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await deliveryApi.requestHandover({ amount: Number(amount), restaurantId: to || null }); toast.success('اتبعت. خلّي المستلم يدوس «استلمت».'); setOpen(false); refresh(); }
    catch (err) { toast.error(errorMessage(err)); cash.reload(); }
    finally { setBusy(false); }
  };
  const cancel = async (id) => { try { await deliveryApi.cancelHandover(id); } catch (e) { toast.error(errorMessage(e)); } refresh(); };

  return <section className="panel">
    <div className="cash-request">
      <div><small className="muted">كاش معاك</small><b className="cash-amount">{money(c.balance)}</b>{c.pending > 0 && <small className="muted">منهم {money(c.pending)} مستني تأكيد</small>}</div>
      <button className="btn btn-primary btn-lg" disabled={c.available <= 0} onClick={start}><Banknote size={18} /> سلّم الكاش</button>
    </div>
    {c.history.slice(0, 5).map((h) => <div key={h.id} className="cash-request">
      <div><b>{money(h.amount)} ← {h.recipient}</b><small className="muted">{timeAgo(h.createdAtUtc)}</small></div>
      <div className="cell-actions"><Badge tone={STATE[h.status]?.[1]}>{STATE[h.status]?.[0] || h.status}</Badge>
        {h.status === 'Pending' && <button className="btn btn-ghost btn-sm" onClick={() => cancel(h.id)}>إلغاء</button>}</div>
    </div>)}
    {open && <Modal title="تسليم كاش" onClose={() => setOpen(false)}><form onSubmit={send}>
      {c.recipients.map((r) => <label key={r.restaurantId || 'platform'} className={`choice ${to === (r.restaurantId || '') ? 'active' : ''}`}>
        <input type="radio" name="cash-to" checked={to === (r.restaurantId || '')} onChange={() => choose(r)} /><span><b>{r.name}</b><small>لحد {money(r.max)}</small></span></label>)}
      <Field label="المبلغ (جنيه)" hint="متكتوب لك أقصى مبلغ. غيّره لو هتسلّم جزء بس."><input type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
      <button className="btn btn-primary btn-lg" disabled={busy}>{busy && <Spinner />} سلّمت {money(Number(amount) || 0)}</button>
    </form></Modal>}
  </section>;
}
