import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Copy, Lock, MessageCircle, Plus, Trash2, Unlock, Users } from 'lucide-react';
import { catalogApi, errorMessage, homeFoodApi } from '../../services/api';
import { useArea, useCart, useDialog, useToast } from '../../context/AppProviders';
import ProductModal from '../../components/ProductModal';
import { EmptyState, ErrorState, Img, PageLoader, Spinner } from '../../components/ui';
import { money, num } from '../../lib/format';

/** One cart line per member + product + options, labelled with the member's name so the cook can pack separately. */
function cartLines(items) {
  const merged = new Map();
  for (const x of items.filter((i) => i.available)) {
    const note = `${x.memberName}${x.note ? `: ${x.note}` : ''}`.slice(0, 200);
    const key = `${x.productId}|${[...x.optionIds].sort().join(',')}|${note}`;
    const found = merged.get(key);
    if (found) found.quantity = Math.min(50, found.quantity + x.quantity);
    else merged.set(key, { product: { id: x.productId, name: x.name, imageUrl: x.imageUrl, price: x.unitPrice }, quantity: x.quantity, selection: { optionIds: x.optionIds, summary: x.optionsSummary || '', unitPrice: x.unitPrice, note } });
  }
  return [...merged.values()];
}

export default function GroupOrderPage() {
  const { code } = useParams();
  const { area } = useArea();
  const cart = useCart();
  const dialog = useDialog();
  const toast = useToast();
  const navigate = useNavigate();
  const [group, setGroup] = useState(null);
  const [menu, setMenu] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => homeFoodApi.group(code).then((g) => { setGroup(g); setError(''); }).catch((e) => setError(errorMessage(e, 'مقدرناش نفتح اللَمّة')));
  // Others add from their own phones, so the page keeps itself up to date.
  useEffect(() => { setGroup(null); refresh(); const t = setInterval(() => { if (!document.hidden) refresh(); }, 7000); return () => clearInterval(t); }, [code]);
  useEffect(() => { if (group?.restaurant.id) catalogApi.restaurant(group.restaurant.id, area?.id).then(setMenu).catch(() => {}); }, [group?.restaurant.id, area?.id]);

  if (error && !group) return <div className="container section"><ErrorState message={error} onRetry={refresh} /></div>;
  if (!group) return <PageLoader />;

  const kitchen = group.restaurant;
  const link = `${window.location.origin}/lamma/${group.code}`;
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast.success('اتنسخ لينك اللَمّة'); } catch { toast.info(link); } };
  const act = async (fn) => { try { await fn(); await refresh(); return true; } catch (e) { toast.error(errorMessage(e)); return false; } };
  const add = (product) => async (selection, quantity) => {
    const ok = await act(() => homeFoodApi.groupAdd(group.code, { productId: product.id, quantity, optionIds: selection.optionIds, note: selection.note || null }));
    if (ok) toast.success(`${product.name} اتضاف للَمّة`);
    return ok;
  };
  const checkout = async () => {
    if (cart.items.length && !(await dialog.confirm({ title: 'نستبدل سلتك؟', message: 'سلتك الحالية هتتفضّى ويتحط مكانها طلب اللَمّة.', confirmText: 'كمّل' }))) return;
    setBusy(true);
    const ok = await act(() => homeFoodApi.groupStatus(group.code, true));
    if (!ok) return setBusy(false);
    const latest = await homeFoodApi.group(group.code).catch(() => group);
    cart.replace(latest.restaurant, cartLines(latest.items));
    navigate('/cart');
  };
  const available = group.items.filter((x) => x.available);

  return <div className="homefood">
    <div className="container section lamma">
      <header className="lamma-head">
        <span className="home-kitchen-icon" aria-hidden="true"><Users size={28} /></span>
        <div><h1 className="page-title">لَمّة على {kitchen.name}</h1><p className="muted">كل واحد يضيف أكله من موبايله، وصاحب اللَمّة يأكد الطلب مرة واحدة.</p></div>
      </header>
      <div className="lamma-share">
        <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(`تعالى ضيف أكلك في لَمّة على ${kitchen.name}: ${link}`)}`} target="_blank" rel="noreferrer"><MessageCircle size={17} /> ابعت على واتساب</a>
        <button className="btn btn-ghost" onClick={copy}><Copy size={16} /> انسخ اللينك</button>
      </div>
      {group.isClosed && <p className="hint-box">اللَمّة مقفولة دلوقتي، محدش يقدر يضيف.</p>}

      <div className="lamma-grid">
        <section className="panel">
          <div className="panel-head"><h2>المنيو</h2><Link to={`/r/${kitchen.id}`} className="link">صفحة المطبخ</Link></div>
          {!menu ? <PageLoader /> : <ul className="lamma-menu">{menu.products.filter((p) => !(p.dailyDate && p.dailyPortions <= 0)).map((p) => <li key={p.id}>
            <Img src={p.imageUrl} alt="" />
            <div><b>{p.name}</b><small>{money(p.price)}{p.dailyDate ? ` · ${p.dailyDate === menu.date ? 'طبخة النهارده' : 'حجز ليوم تاني'}` : ''}</small></div>
            <button className="btn btn-ghost btn-sm" disabled={group.isClosed} onClick={() => setOpen(p)} aria-label={`ضيف ${p.name}`}><Plus size={16} /> ضيف</button>
          </li>)}</ul>}
        </section>

        <section className="panel">
          <div className="panel-head"><h2>مين طلب إيه</h2><span className="muted">{num(group.items.length)} صنف</span></div>
          {group.items.length === 0 ? <EmptyState icon="bag" title="لسه محدش ضاف حاجة">ابدأ إنت، وابعت اللينك لصحابك.</EmptyState> : <ul className="lamma-lines">{group.items.map((x) => <li key={x.id} className={x.available ? '' : 'is-out'}>
            <div><b>{num(x.quantity)}× {x.name}</b><small>{x.memberName}{x.optionsSummary ? ` · ${x.optionsSummary}` : ''}{x.note ? ` · ${x.note}` : ''}{x.available ? '' : ' · مبقاش متاح'}</small></div>
            {x.available && <span>{money(x.unitPrice * x.quantity)}</span>}
            {x.canRemove && <button className="icon-btn" aria-label={`شيل ${x.name}`} onClick={() => act(() => homeFoodApi.groupRemove(group.code, x.id))}><Trash2 size={16} /></button>}
          </li>)}</ul>}
          {group.members.length > 0 && <div className="lamma-split"><h3>الحساب على كل واحد</h3>
            {group.members.map((m) => <div key={m.id}><span>{m.name}{m.isMe ? ' (إنت)' : ''}</span><b>{money(m.total)}</b></div>)}
            <div className="lamma-total"><span>مجموع الأكل</span><b>{money(group.subtotal)}</b></div>
            <small className="muted">التوصيل ورسوم الخدمة بتتحسب عند تأكيد الطلب.</small></div>}
          {group.isHost && <div className="lamma-host">
            <button className="btn btn-ghost" onClick={() => act(() => homeFoodApi.groupStatus(group.code, !group.isClosed))}>{group.isClosed ? <><Unlock size={16} /> افتح الإضافة</> : <><Lock size={16} /> اقفل الإضافة</>}</button>
            <button className="btn btn-primary" disabled={!available.length || busy} onClick={checkout}>{busy ? <Spinner /> : 'كمّل الطلب'}</button>
          </div>}
        </section>
      </div>
    </div>
    {open && menu && <ProductModal product={open} restaurant={menu.restaurant} onClose={() => setOpen(null)} canOrder={!group.isClosed} blockedText="اللَمّة مقفولة" onAdd={add(open)} addText="ضيف للَمّة" />}
  </div>;
}
