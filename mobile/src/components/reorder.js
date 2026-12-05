import { router } from 'expo-router';
import { buildSelection } from './store';
import { catalogApi } from '../lib/api';
import { useArea, useCart, useToast } from '../context/app';

/** Rebuilds a past order in the cart, skipping items or options that aren't available anymore. */
export function useReorder() {
  const cart = useCart();
  const { area } = useArea();
  const toast = useToast();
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
        if (!(product.optionGroups || []).every((g) => selected[g.id].length >= g.minSelect && selected[g.id].length <= g.maxSelect)) continue;
        const sel = buildSelection(product, selected);
        lines.push({ key: `${product.id}|${sel.optionIds.sort().join(',')}|`, id: product.id, name: product.name, imageUrl: product.imageUrl, quantity: item.quantity, price: sel.unitPrice, optionIds: sel.optionIds, optionsSummary: sel.summary, note: '' });
      }
      if (!lines.length) { toast.error('الأصناف دي مش متاحة دلوقتي.'); return; }
      cart.replace(menu.restaurant, lines);
      router.navigate('/cart');
    } catch { toast.error('مقدرناش نجهز الطلب تاني.'); }
  };
}

