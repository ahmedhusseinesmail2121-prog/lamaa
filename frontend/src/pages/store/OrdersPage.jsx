import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RotateCcw, Star, ChevronLeft } from 'lucide-react';
import { ordersApi, catalogApi } from '../../services/api';
import { useArea, useCart, useToast } from '../../context/AppProviders';
import { buildSelection } from '../../components/ProductModal';
import { EmptyState, ErrorState, Img, PageLoader, StatusBadge, Tabs, useAsync } from '../../components/ui';
import { dateTime, money, num } from '../../lib/format';

/**
 * Rebuilds a basket from a past order using the restaurant's current menu, prices and options.
 * Lines whose options no longer exist (or no longer satisfy required groups) are skipped.
 */
export function useReorder() {
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const { area } = useArea();
  return async (order) => {
    try {
      const menu = await catalogApi.restaurant(order.restaurant.id, area?.id);
      const lines = [];
      for (const item of order.items) {
        const product = menu.products.find((p) => p.id === item.productId);
        if (!product) continue;
        const wanted = (item.optionIds || '').split(',').filter(Boolean);
        const selected = {};
        for (const g of product.optionGroups || []) selected[g.id] = g.options.filter((o) => wanted.includes(o.id)).map((o) => o.id);
        const valid = (product.optionGroups || []).every((g) => selected[g.id].length >= g.minSelect && selected[g.id].length <= g.maxSelect);
        if (!valid) continue;
        lines.push({ product, quantity: item.quantity, selection: buildSelection(product, selected) });
      }
      if (!lines.length) return toast.error('الأصناف دي مش متاحة دلوقتي.');
      cart.replace(menu.restaurant, lines);
      if (lines.length < order.items.length) toast.info('شوية أصناف أو اختيارات مبقتش متاحة، ضفنا الباقي.');
      navigate('/cart');
    } catch { toast.error('مقدرناش نجهّز الطلب تاني.'); }
  };
}

export default function OrdersPage() {
  const [scope, setScope] = useState('active');
  const { data, loading, error, reload } = useAsync(() => ordersApi.mine(scope), [scope]);
  const reorder = useReorder();
  return <div className="container section narrow">
    <h1 className="page-title">طلباتي</h1>
    <Tabs value={scope} onChange={setScope} tabs={[{ value: 'active', label: 'شغالة دلوقتي' }, { value: 'past', label: 'السابقة' }]} />
    {loading ? <PageLoader /> : error ? <ErrorState message={error} onRetry={reload} />
      : !data.length ? <EmptyState icon={scope === 'active' ? 'bike' : 'receipt'} title={scope === 'active' ? 'مفيش طلبات شغالة' : 'مفيش طلبات سابقة'} action={<Link to="/" className="btn btn-primary">اطلب حاجة</Link>}>
        {scope === 'active' ? 'أول ما تطلب هتقدر تتابع طلبك من هنا لحظة بلحظة.' : 'طلباتك اللي اتوصلت هتظهر هنا وتقدر تطلبها تاني بضغطة.'}</EmptyState>
        : <ul className="order-list">{data.map((o) => <li key={o.id} className="order-card">
          <Link to={`/orders/${o.id}`} className="order-card-link">
            <Img src={o.restaurant.logoUrl || o.restaurant.imageUrl} alt="" className="order-card-img" />
            <div className="order-card-info">
              <div className="order-card-top"><b>{o.restaurant.name}</b><StatusBadge status={o.status} /></div>
              <small>{o.items.map((i) => `${num(i.quantity)}× ${i.productName}`).join('، ')}</small>
              <small className="muted">{dateTime(o.createdAtUtc)}</small>
            </div>
            <div className="order-card-end"><b>{money(o.total)}</b><ChevronLeft size={18} /></div>
          </Link>
          {o.status === 'Delivered' && <div className="order-card-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => reorder(o)}><RotateCcw size={15} /> اطلبه تاني</button>
            {!o.hasReview && <Link to={`/orders/${o.id}#review`} className="btn btn-ghost btn-sm"><Star size={15} /> قيّم الطلب</Link>}
          </div>}
        </li>)}</ul>}
  </div>;
}
