import { Copy, Gift, Share2, Users } from 'lucide-react';
import { platformApi } from '../../services/api';
import { useToast } from '../../context/AppProviders';
import { EmptyState, ErrorState, PageLoader, useAsync } from '../../components/ui';
import { dateTime, money, num } from '../../lib/format';

export default function RewardsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => platformApi.rewards(), []);
  if (loading) return <PageLoader />;
  if (error) return <div className="container section"><ErrorState message={error} onRetry={reload} /></div>;
  const link = `${window.location.origin}/?ref=${data.referralCode}`;
  const shareText = `اطلب أكلك من لَمّة، وخد ${num(data.referralBonus)} جنيه في محفظتك مع أول طلب: ${link}`;
  const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); toast.success(msg); } catch { toast.error('مقدرناش ننسخ. انسخه بإيدك.'); } };
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'لَمّة', text: shareText }); } catch { /* cancelled */ } }
    else window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener');
  };
  const toNext = Math.max(0, data.minPointsToRedeem - data.points);

  return <div className="container section narrow rewards">
    <h1 className="page-title">نقاطي ودعواتي</h1>
    <section className="panel points-card">
      <Gift size={26} />
      <div><small>رصيد نقاطك</small><b>{num(data.points)} نقطة</b><span className="muted">تساوي {money(data.pointsValue)}</span></div>
      <p>{toNext > 0 ? `فاضلك ${num(toNext)} نقطة وتقدر تستخدمها كخصم في السلة.` : 'تقدر تستخدم نقاطك كخصم من صفحة السلة.'} بتكسب {num(data.pointsPerPound)} نقطة على كل جنيه بعد ما الطلب يوصل.</p>
    </section>

    {data.referralBonus > 0 && <section className="panel invite-card">
      <div className="panel-head"><h2><Users size={18} /> ادعي صحابك</h2></div>
      <p>صاحبك ياخد {money(data.referralBonus)} في محفظته، وإنت كمان تاخد {money(data.referralBonus)} أول ما يوصله أول طلب بـ {money(data.referralMinOrder)} أو أكتر.</p>
      <div className="invite-code"><span dir="ltr">{data.referralCode}</span><button className="btn btn-ghost btn-sm" onClick={() => copy(link, 'اتنسخ لينك الدعوة')}><Copy size={15} /> انسخ اللينك</button></div>
      <button className="btn btn-primary btn-block" onClick={share}><Share2 size={16} /> ابعت الدعوة</button>
      <p className="muted small">دعيت {num(data.invited)}، وأخدت هدية عن {num(data.rewarded)}.</p>
    </section>}

    <section className="panel">
      <h2>حركة النقاط</h2>
      {data.history.length === 0 ? <EmptyState icon="star" title="لسه مفيش نقاط">اطلب أول طلب وهتبدأ تجمع نقاط.</EmptyState>
        : <ul className="tx-list">{data.history.map((h) => <li key={h.id}><div><b>{h.reason}</b><small className="muted">{dateTime(h.createdAtUtc)}</small></div><b className={h.points > 0 ? 'ok-text' : 'danger-text'} dir="ltr">{h.points > 0 ? '+' : '−'}{num(Math.abs(h.points))}</b></li>)}</ul>}
    </section>
  </div>;
}
