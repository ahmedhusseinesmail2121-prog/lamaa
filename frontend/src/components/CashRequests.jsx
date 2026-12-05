import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { errorMessage } from '../services/api';
import { useDialog, useToast } from '../context/AppProviders';
import { useAsync } from './ui';
import { money, timeAgo } from '../lib/format';

/** Cash couriers say they're handing over, waiting for the receiver (admin or store) to confirm with one tap. */
export default function CashRequests({ load, decide, onChange, deps = [] }) {
  const toast = useToast();
  const dialog = useDialog();
  const list = useAsync(load, deps);
  const [busy, setBusy] = useState('');
  useEffect(() => { const t = setInterval(() => list.reload(), 15000); return () => clearInterval(t); }, deps);

  const answer = async (h, accept) => {
    if (!accept && !await dialog.confirm({ title: 'رفض التسليم؟', message: `${money(h.amount)} من ${h.courier}. ارفض لو المبلغ ما وصلكش أو مش مظبوط.`, confirmText: 'ارفض' })) return;
    setBusy(h.id);
    try { await decide(h.id, accept); toast.success(accept ? `استلمت ${money(h.amount)}` : 'اترفض الطلب'); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setBusy(''); list.reload(); onChange?.(); }
  };

  if (list.error) return <p className="error-box">{list.error}</p>;
  if (!list.data?.length) return null;
  return <section className="panel">
    <div className="panel-head"><h2>كاش مستني تأكيدك</h2></div>
    {list.data.map((h) => <div key={h.id} className="cash-request">
      <div><b className="cash-amount">{money(h.amount)}</b><small className="muted">{h.courier} · {timeAgo(h.createdAtUtc)}</small></div>
      <div className="cell-actions">
        <button className="btn btn-ghost btn-sm" disabled={busy === h.id} onClick={() => answer(h, false)}><X size={15} /> لأ</button>
        <button className="btn btn-primary btn-lg" disabled={busy === h.id} onClick={() => answer(h, true)}><Check size={18} /> استلمت</button>
      </div>
    </div>)}
  </section>;
}
