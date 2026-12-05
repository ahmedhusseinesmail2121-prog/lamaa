import { useMemo, useState } from 'react';
import { Img, Modal, Stepper } from './ui';
import { useCart, useToast } from '../context/AppProviders';
import { money, num } from '../lib/format';

const hint = (g) => g.minSelect >= 1 && g.maxSelect === 1 ? 'اختار واحد'
  : g.minSelect >= 1 ? `اختار من ${num(g.minSelect)} لـ ${num(g.maxSelect)}`
    : g.maxSelect === 1 ? 'اختياري' : `اختياري، لحد ${num(g.maxSelect)}`;

/** Builds { optionIds, summary, unitPrice } from the current selection. */
export function buildSelection(product, selected) {
  const ids = [];
  const parts = [];
  let price = Number(product.price);
  for (const g of product.optionGroups || []) {
    const chosen = g.options.filter((o) => selected[g.id]?.includes(o.id));
    chosen.forEach((o) => { ids.push(o.id); price += Number(o.priceDelta); });
    if (chosen.length) parts.push(`${g.name}: ${chosen.map((o) => o.name).join(' + ')}`);
  }
  return { optionIds: ids, summary: parts.join('، '), unitPrice: price };
}

export default function ProductModal({ product, restaurant, onClose, canOrder = true, blockedText, onAdd, addText = 'ضيف للسلة' }) {
  const cart = useCart();
  const toast = useToast();
  const groups = product.optionGroups || [];
  // Preselect the first option of required single-choice groups (e.g. size) to save a tap.
  const [selected, setSelected] = useState(() => Object.fromEntries(groups.filter((g) => g.minSelect === 1 && g.maxSelect === 1 && g.options[0]).map((g) => [g.id, [g.options[0].id]])));
  const [qty, setQty] = useState(1);
  const [showErrors, setShowErrors] = useState(false);
  const [note, setNote] = useState('');

  const missing = useMemo(() => groups.filter((g) => (selected[g.id]?.length || 0) < g.minSelect), [groups, selected]);
  const selection = buildSelection(product, selected);

  const toggle = (g, optionId) => setSelected((s) => {
    const current = s[g.id] || [];
    if (g.maxSelect === 1) return { ...s, [g.id]: current.includes(optionId) && g.minSelect === 0 ? [] : [optionId] };
    if (current.includes(optionId)) return { ...s, [g.id]: current.filter((x) => x !== optionId) };
    if (current.length >= g.maxSelect) { toast.info(`أقصى عدد في ${g.name} هو ${num(g.maxSelect)}`); return s; }
    return { ...s, [g.id]: [...current, optionId] };
  });
  const add = async () => {
    if (missing.length) { setShowErrors(true); document.getElementById(`og-${missing[0].id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (onAdd) { if (await onAdd({ ...selection, note }, qty)) onClose(); return; }
    if (await cart.add(product, restaurant, qty, { ...selection, note })) { toast.success(`${product.name} اتضاف للسلة`); onClose(); }
  };

  return <Modal title={product.name} onClose={onClose} size="sm"
    footer={<div className="product-modal-foot"><Stepper value={qty} onChange={setQty} min={1} />
      <button className="btn btn-primary btn-block" onClick={add} disabled={!canOrder}>{canOrder ? <>{addText} <span className="btn-price">{money(selection.unitPrice * qty)}</span></> : blockedText || 'المطعم مقفول دلوقتي'}</button></div>}>
    <Img src={product.imageUrl} alt="" className="product-modal-img" />
    {product.description && <p className="product-modal-desc">{product.description}</p>}
    <b className="product-modal-price">{money(product.price)}</b>
    {groups.map((g) => {
      const multi = g.maxSelect > 1;
      const error = showErrors && missing.includes(g);
      return <fieldset key={g.id} id={`og-${g.id}`} className={`option-group ${error ? 'has-error' : ''}`}>
        <legend><b>{g.name}</b><span className={`badge ${g.minSelect ? (error ? 'badge-chili' : 'badge-saffron') : 'badge-muted'}`}>{g.minSelect ? 'مطلوب' : 'اختياري'}</span><small>{hint(g)}</small></legend>
        {g.options.map((o) => {
          const checked = selected[g.id]?.includes(o.id) || false;
          return <label key={o.id} className={`option-row ${checked ? 'active' : ''}`}>
            <input type={multi ? 'checkbox' : 'radio'} name={`g-${g.id}`} checked={checked} onChange={() => toggle(g, o.id)} onClick={() => { if (!multi && checked && g.minSelect === 0) toggle(g, o.id); }} />
            <span>{o.name}</span>
            {Number(o.priceDelta) > 0 && <small>+ {money(o.priceDelta)}</small>}
          </label>;
        })}
        {error && <small className="field-error">اختار {g.name} الأول</small>}
      </fieldset>;
    })}
    <label className="item-note">
      <b>ملاحظة على الصنف</b><small className="muted">اختياري، مثلًا: من غير بصل، الصوص على جنب</small>
      <textarea rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="اكتب طلبك الخاص" />
    </label>
  </Modal>;
}
