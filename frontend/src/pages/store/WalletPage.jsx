import { useState } from 'react';
import { Copy, Upload, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { errorMessage, walletApi } from '../../services/api';
import { useToast } from '../../context/AppProviders';
import { Badge, EmptyState, ErrorState, Field, PageLoader, Spinner, Tabs, useAsync } from '../../components/ui';
import { dateTime, money } from '../../lib/format';

const TOPUP_STATUS = { Pending: ['saffron', 'بتتراجع'], Approved: ['herb', 'اتضاف'], Rejected: ['chili', 'مرفوض'] };
const QUICK = [100, 200, 500, 1000];

export default function WalletPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => Promise.all([walletApi.get(), walletApi.paymentOptions()]), []);
  const [tab, setTab] = useState('activity');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [proof, setProof] = useState(null);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="container section"><ErrorState message={error} onRetry={reload} /></div>;
  if (loading || !data) return <PageLoader />;
  const [wallet, options] = data;
  const phone = options?.manualInstapay?.accountPhone;

  const submit = async (e) => {
    e.preventDefault();
    if (!proof) return toast.error('ارفع صورة إثبات التحويل');
    setBusy(true);
    try {
      const fd = new FormData(); fd.append('amount', amount); fd.append('transferReference', reference); fd.append('proof', proof);
      await walletApi.submitTopUp(fd);
      toast.success('طلب الشحن اتبعت. هيتضاف الرصيد بعد ما نراجع التحويل.');
      setAmount(''); setReference(''); setProof(null); e.target.reset(); setTab('requests'); reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  return <div className="container section narrow">
    <h1 className="page-title">محفظة لَمّة</h1>
    <section className="wallet-card">
      <small>رصيدك</small><b>{money(wallet.balance)}</b>
      <span>ادفع طلباتك من المحفظة بضغطة، ولو اتلغى طلب الفلوس بترجع هنا على طول.</span>
    </section>

    <section className="panel">
      <h2>اشحن رصيدك بـ InstaPay</h2>
      <ol className="steps">
        <li>حوّل المبلغ على الرقم ده من تطبيق InstaPay:
          {phone ? <div className="copy-line"><b dir="ltr">{phone}</b><button type="button" className="btn btn-ghost btn-sm" onClick={() => { navigator.clipboard?.writeText(phone); toast.success('اتنسخ الرقم'); }}><Copy size={15} /> انسخ</button></div>
            : <p className="muted">رقم التحويل مش متاح دلوقتي. كلّم الدعم.</p>}
        </li>
        <li>اكتب رقم العملية وارفع صورة التحويل.</li>
        <li>هنراجع التحويل ونضيف الرصيد، وهيوصلك إشعار.</li>
      </ol>
      <form className="topup-form" onSubmit={submit}>
        <Field label="المبلغ">
          <div className="quick-amounts">{QUICK.map((q) => <button type="button" key={q} className={`chip ${Number(amount) === q ? 'active' : ''}`} onClick={() => setAmount(String(q))}>{money(q)}</button>)}</div>
          <input required type="number" min="10" max="50000" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="أو اكتب مبلغ تاني" inputMode="numeric" />
        </Field>
        <Field label="رقم العملية في InstaPay"><input required maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" /></Field>
        <label className="file-drop"><Upload size={20} /><span>{proof ? proof.name : 'ارفع صورة التحويل (JPG أو PNG، حتى 4 ميجا)'}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProof(e.target.files?.[0] || null)} hidden /></label>
        <button className="btn btn-primary" disabled={busy}>{busy && <Spinner />} ابعت طلب الشحن</button>
      </form>
    </section>

    <Tabs value={tab} onChange={setTab} tabs={[{ value: 'activity', label: 'حركة المحفظة' }, { value: 'requests', label: 'طلبات الشحن', count: wallet.topUpRequests.filter((x) => x.status === 'Pending').length || null }]} />
    {tab === 'activity' ? (!wallet.transactions.length ? <EmptyState icon="wallet" title="مفيش حركات لسه" />
      : <ul className="tx-list">{wallet.transactions.map((t) => <li key={t.id}>
        <span className={`tx-icon ${t.type === 'Credit' ? 'in' : 'out'}`}>{t.type === 'Credit' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span>
        <div><b>{t.description}</b><small>{dateTime(t.createdAtUtc)}</small></div>
        <b className={t.type === 'Credit' ? 'ok-text' : ''}>{t.type === 'Credit' ? '+' : '−'} {money(t.amount)}</b>
      </li>)}</ul>)
      : (!wallet.topUpRequests.length ? <EmptyState icon="receipt" title="مفيش طلبات شحن" />
        : <ul className="tx-list">{wallet.topUpRequests.map((r) => { const [tone, label] = TOPUP_STATUS[r.status] || ['muted', r.status]; return <li key={r.id}>
          <div><b>{money(r.amount)}</b><small dir="ltr">#{r.transferReference}</small><small>{dateTime(r.createdAtUtc)}</small>{r.adminNote && <small>ملاحظة: {r.adminNote}</small>}</div>
          <Badge tone={tone}>{label}</Badge></li>; })}</ul>)}
  </div>;
}
