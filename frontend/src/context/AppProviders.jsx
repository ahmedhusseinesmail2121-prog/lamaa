import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { authApi, catalogApi, meApi, tokenStore } from '../services/api';
import { Modal } from '../components/ui';

/* ------------------------------------------------------------------ Auth */
const AuthContext = createContext(null);
const readUser = () => { try { return JSON.parse(localStorage.getItem('lamma_user') || 'null'); } catch { return null; } };

export const homeForRole = (role) => ({ Admin: '/admin', Restaurant: '/restaurant', Courier: '/courier' }[role] || '/');

function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (tokenStore.get() ? readUser() : null));
  const [favorites, setFavorites] = useState(() => new Set());

  const persist = (data) => {
    tokenStore.set(data.accessToken);
    tokenStore.setRefresh(data.refreshToken);
    localStorage.setItem('lamma_user', JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };
  const login = async (email, password) => persist(await authApi.login({ email, password }));
  // Invite links look like /?ref=CODE; the code is kept until the visitor creates an account.
  const referral = () => { try { return localStorage.getItem('lamma_ref') || undefined; } catch { return undefined; } };
  const register = async (payload) => { const u = persist(await authApi.register({ ...payload, referralCode: referral() })); try { localStorage.removeItem('lamma_ref'); } catch { /* ignore */ } return u; };
  const resetPassword = async (payload) => persist(await authApi.resetPassword(payload));
  const logout = useCallback(() => { authApi.logout(tokenStore.getRefresh()); tokenStore.clear(); setUser(null); setFavorites(new Set()); }, []);
  const loginWithOtp = async (payload) => { const data = await authApi.otpVerify({ ...payload, referralCode: referral() }); return data.needsName ? data : { user: persist(data) }; };
  const can = (permission) => user?.role === 'Admin' && (user.permissions?.length ? user.permissions.includes(permission) : true);
  const updateUser = (patch) => setUser((u) => { const next = { ...u, ...patch }; localStorage.setItem('lamma_user', JSON.stringify(next)); return next; });

  useEffect(() => {
    const onLogout = () => { setUser(null); setFavorites(new Set()); };
    const onSession = (e) => setUser(e.detail);
    window.addEventListener('lamma:logout', onLogout);
    window.addEventListener('lamma:session', onSession);
    return () => { window.removeEventListener('lamma:logout', onLogout); window.removeEventListener('lamma:session', onSession); };
  }, []);
  useEffect(() => {
    if (user?.role === 'Customer') meApi.favoriteIds().then((ids) => setFavorites(new Set(ids))).catch(() => {});
  }, [user?.id, user?.role]);

  const toggleFavorite = async (restaurantId) => {
    const has = favorites.has(restaurantId);
    setFavorites((s) => { const n = new Set(s); has ? n.delete(restaurantId) : n.add(restaurantId); return n; });
    try { has ? await meApi.removeFavorite(restaurantId) : await meApi.addFavorite(restaurantId); }
    catch { setFavorites((s) => { const n = new Set(s); has ? n.add(restaurantId) : n.delete(restaurantId); return n; }); }
    return !has;
  };

  const value = { user, isAuthed: !!user, login, loginWithOtp, can, register, resetPassword, logout, updateUser, favorites, toggleFavorite };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);

/* ------------------------------------------------------------------ Toasts */
const ToastContext = createContext(null);
function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, tone = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  const api = useMemo(() => ({ success: (m) => push(m, 'success'), error: (m) => push(m, 'error'), info: (m) => push(m, 'info') }), [push]);
  const Icon = { success: CheckCircle2, error: AlertTriangle, info: Info };
  return <ToastContext.Provider value={api}>
    {children}
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => { const I = Icon[t.tone]; return <div key={t.id} className={`toast toast-${t.tone}`}><I size={18} /><span>{t.message}</span><button aria-label="إغلاق" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}><X size={16} /></button></div>; })}
    </div>
  </ToastContext.Provider>;
}
export const useToast = () => useContext(ToastContext);

/* ------------------------------------------------------------------ Dialogs (confirm / prompt) */
const DialogContext = createContext(null);
function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [value, setValue] = useState('');
  const resolver = useRef(null);
  const open = (opts) => new Promise((resolve) => { resolver.current = resolve; setValue(opts.defaultValue || ''); setDialog(opts); });
  const close = (result) => { resolver.current?.(result); setDialog(null); };
  const api = useMemo(() => ({
    confirm: (opts) => open({ kind: 'confirm', ...opts }),
    prompt: (opts) => open({ kind: 'prompt', ...opts }),
  }), []);
  return <DialogContext.Provider value={api}>
    {children}
    {dialog && <Modal title={dialog.title} onClose={() => close(dialog.kind === 'prompt' ? null : false)} size="sm">
      <form onSubmit={(e) => { e.preventDefault(); if (dialog.kind === 'prompt' && dialog.required && !value.trim()) return; close(dialog.kind === 'prompt' ? value : true); }}>
        {dialog.message && <p className="dialog-message">{dialog.message}</p>}
        {dialog.kind === 'prompt' && <label className="field"><span>{dialog.label}</span>
          {dialog.multiline ? <textarea autoFocus rows={3} value={value} onChange={(e) => setValue(e.target.value)} placeholder={dialog.placeholder} />
            : <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={dialog.placeholder} />}
          {dialog.required && <small className="hint">مطلوب</small>}
        </label>}
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={() => close(dialog.kind === 'prompt' ? null : false)}>{dialog.cancelText || 'رجوع'}</button>
          <button type="submit" className={`btn ${dialog.danger ? 'btn-danger' : 'btn-primary'}`} disabled={dialog.kind === 'prompt' && dialog.required && !value.trim()}>{dialog.confirmText || 'تأكيد'}</button>
        </div>
      </form>
    </Modal>}
  </DialogContext.Provider>;
}
export const useDialog = () => useContext(DialogContext);

/* ------------------------------------------------------------------ Theme */
const ThemeContext = createContext(null);
function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => localStorage.getItem('lamma_theme') || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('lamma_theme', theme); }, [theme]);
  return <ThemeContext.Provider value={{ theme, toggle: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')) }}>{children}</ThemeContext.Provider>;
}
export const useTheme = () => useContext(ThemeContext);

/* ------------------------------------------------------------------ Delivery area */
const AreaContext = createContext(null);
const readArea = () => { try { return JSON.parse(localStorage.getItem('lamma_area') || 'null'); } catch { return null; } };

function AreaProvider({ children }) {
  const [area, setAreaState] = useState(readArea);
  const [areas, setAreas] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const { user } = useAuth();
  useEffect(() => { catalogApi.areas().then(setAreas).catch(() => {}); }, []);
  const setArea = useCallback((a) => {
    const next = a ? { id: a.id, name: a.name, city: a.city } : null;
    setAreaState(next);
    if (next) localStorage.setItem('lamma_area', JSON.stringify(next)); else localStorage.removeItem('lamma_area');
  }, []);
  // First login on this device: use the customer's default saved address.
  useEffect(() => {
    if (user?.role !== 'Customer' || readArea()) return;
    meApi.addresses().then((rows) => {
      const a = rows.find((x) => x.isDefault && x.areaId) || rows.find((x) => x.areaId);
      if (a) setArea({ id: a.areaId, name: a.area, city: '' });
    }).catch(() => {});
  }, [user?.id]);
  const value = { area, areas, setArea, pickerOpen, openPicker: () => setPickerOpen(true), closePicker: () => setPickerOpen(false) };
  return <AreaContext.Provider value={value}>{children}</AreaContext.Provider>;
}
export const useArea = () => useContext(AreaContext);

/* ------------------------------------------------------------------ Cart */
const CartContext = createContext(null);
const EMPTY_CART = { restaurant: null, items: [], notes: '' };
/** A line is identified by the product AND its selected options. */
export const lineKey = (productId, optionIds = [], note = '') => `${productId}|${[...optionIds].sort().join(',')}|${(note || '').trim()}`;
const readCart = () => {
  try {
    const c = JSON.parse(localStorage.getItem('lamma_cart') || 'null') || EMPTY_CART;
    return { ...c, items: (c.items || []).map((x) => ({ optionIds: [], optionsSummary: '', ...x, key: lineKey(x.id, x.optionIds, x.note) })) };
  } catch { return EMPTY_CART; }
};

function CartProvider({ children }) {
  const [cart, setCart] = useState(readCart);
  const dialog = useDialog();
  useEffect(() => { localStorage.setItem('lamma_cart', JSON.stringify(cart)); }, [cart]);

  const pickRestaurant = (r) => ({ id: r.id, name: r.name, deliveryFee: Number(r.deliveryFee || 0), minOrderAmount: Number(r.minOrderAmount || 0), deliveryMinutes: r.deliveryMinutes, imageUrl: r.imageUrl, logoUrl: r.logoUrl });
  const makeLine = (product, quantity, selection) => {
    const optionIds = selection?.optionIds || [];
    return {
      key: lineKey(product.id, optionIds, selection?.note), id: product.id, name: product.name, imageUrl: product.imageUrl, quantity,
      price: Number(selection?.unitPrice ?? product.price), optionIds, optionsSummary: selection?.summary || '', note: (selection?.note || '').trim(),
      ...(product.dailyDate && { dailyDate: product.dailyDate }),
    };
  };

  /**
   * Adds a product (optionally with selected options: { optionIds, summary, unitPrice }).
   * Asks before replacing a basket from another restaurant. Returns true if added.
   */
  const add = async (product, restaurant, quantity = 1, selection = null) => {
    const line = makeLine(product, quantity, selection);
    if (cart.restaurant && cart.restaurant.id !== restaurant.id && cart.items.length) {
      const ok = await dialog.confirm({
        title: 'تبدأ سلة جديدة؟',
        message: `سلتك فيها أكل من ${cart.restaurant.name}. لو كمّلت هنفضّيها ونبدأ سلة من ${restaurant.name}.`,
        confirmText: 'سلة جديدة', danger: true,
      });
      if (!ok) return false;
      setCart({ restaurant: pickRestaurant(restaurant), items: [line], notes: '' });
      return true;
    }
    setCart((c) => {
      const found = c.items.find((x) => x.key === line.key);
      const items = found
        ? c.items.map((x) => (x.key === line.key ? { ...x, quantity: Math.min(50, x.quantity + quantity) } : x))
        : [...c.items, line];
      return { ...c, restaurant: pickRestaurant(restaurant), items };
    });
    return true;
  };
  const setQuantity = (key, quantity) => setCart((c) => {
    const items = quantity <= 0 ? c.items.filter((x) => x.key !== key) : c.items.map((x) => (x.key === key ? { ...x, quantity: Math.min(50, quantity) } : x));
    return { ...c, items, restaurant: items.length ? c.restaurant : null };
  });
  /** Changes a line's note; lines that end up identical are merged. */
  const setLineNote = (key, note) => setCart((c) => {
    const line = c.items.find((x) => x.key === key);
    if (!line) return c;
    const updated = { ...line, note: note.trim().slice(0, 200), key: lineKey(line.id, line.optionIds, note) };
    const twin = c.items.find((x) => x.key === updated.key && x.key !== key);
    const items = twin
      ? c.items.filter((x) => x.key !== key).map((x) => (x.key === twin.key ? { ...x, quantity: Math.min(50, x.quantity + line.quantity) } : x))
      : c.items.map((x) => (x.key === key ? updated : x));
    return { ...c, items };
  });
  const clear = () => setCart(EMPTY_CART);
  const setNotes = (notes) => setCart((c) => ({ ...c, notes }));
  /** Replace the basket (reorder). items: [{ product, quantity, selection }] */
  const replace = (restaurant, lines) => setCart({ restaurant: pickRestaurant(restaurant), items: lines.map((l) => makeLine(l.product, l.quantity, l.selection)), notes: '' });

  const subtotal = cart.items.reduce((s, x) => s + x.price * x.quantity, 0);
  const count = cart.items.reduce((s, x) => s + x.quantity, 0);
  const deliveryFee = cart.items.length ? cart.restaurant?.deliveryFee || 0 : 0;
  /** Total quantity of a product across all its option combinations. */
  const quantityOf = (productId) => cart.items.filter((x) => x.id === productId).reduce((s, x) => s + x.quantity, 0);
  const plainKey = (productId) => lineKey(productId, []);
  const value = { ...cart, add, setQuantity, setLineNote, clear, setNotes, replace, subtotal, count, deliveryFee, total: subtotal + deliveryFee, quantityOf, plainKey };
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export const useCart = () => useContext(CartContext);

export default function AppProviders({ children }) {
  return <ThemeProvider><ToastProvider><DialogProvider><AuthProvider><AreaProvider><CartProvider>{children}</CartProvider></AreaProvider></AuthProvider></DialogProvider></ToastProvider></ThemeProvider>;
}
