import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle2, CircleAlert } from 'lucide-react-native';
import { authApi, clearSession, meApi, onSession, saveSession } from '../lib/api';
import { unregisterPush } from '../lib/push';
import { KEYS, storage } from '../lib/storage';
import { Txt } from '../components/ui';
import { useColors } from '../lib/theme';

/* ---------------- Toast ---------------- */
const ToastCtx = createContext(null);
export const useToast = () => useContext(ToastCtx);
function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const show = useCallback((message, tone = 'success') => {
    clearTimeout(timer.current);
    setToast({ message, tone });
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start();
    timer.current = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: Platform.OS !== 'web' }).start(() => setToast(null)), 2800);
  }, [opacity]);
  const api = useMemo(() => ({ success: (m) => show(m, 'success'), error: (m) => show(m, 'error') }), [show]);
  const Icon = toast?.tone === 'error' ? CircleAlert : CheckCircle2;
  return <ToastCtx.Provider value={api}>
    {children}
    {toast && <Animated.View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, top: insets.top + 8, opacity, zIndex: 999 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.ink, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12 }}>
        <Icon size={20} color={toast.tone === 'error' ? '#FF8A75' : '#6EE7A8'} />
        <Txt color={c.bg} weight="medium" style={{ flex: 1 }}>{toast.message}</Txt>
      </View>
    </Animated.View>}
  </ToastCtx.Provider>;
}

/** Native confirm dialog that resolves to true/false. */
export function confirm({ title, message, confirmText = 'تمام', cancelText = 'رجوع', danger }) {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.(`${title}\n${message || ''}`) ?? true);
  return new Promise((resolve) => Alert.alert(title, message, [
    { text: cancelText, style: 'cancel', onPress: () => resolve(false) },
    { text: confirmText, style: danger ? 'destructive' : 'default', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) }));
}

/* ---------------- Auth ---------------- */
const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    storage.getJson(KEYS.user).then(async (u) => { await storage.get(KEYS.access); await storage.get(KEYS.refresh); setUser(u); setReady(true); });
    return onSession((e) => { if (e.type === 'logout') setUser(null); if (e.type === 'user') setUser(e.user); });
  }, []);
  const persist = async (data) => { await saveSession(data); setUser(data.user); return data.user; };
  const value = useMemo(() => ({
    user, ready, isAuthed: !!user,
    login: async (identifier, password) => persist(await authApi.login({ email: identifier, password })),
    register: async (payload) => {
      const referralCode = (await storage.get(KEYS.ref)) || undefined;
      const user = await persist(await authApi.register({ ...payload, referralCode }));
      await storage.set(KEYS.ref, null);
      return user;
    },
    requestOtp: (phone) => authApi.otpRequest(phone),
    verifyOtp: async (payload) => {
      const referralCode = (await storage.get(KEYS.ref)) || undefined;
      const data = await authApi.otpVerify({ ...payload, referralCode });
      if (data.needsName) return data;
      await storage.set(KEYS.ref, null);
      return { user: await persist(data) };
    },
    logout: async () => { await unregisterPush().catch(() => {}); const r = await storage.get(KEYS.refresh); if (r) authApi.logout(r); await clearSession(); setUser(null); },
    refreshProfile: async () => { const me = await meApi.get(); const merged = { ...user, ...me }; setUser(merged); await storage.setJson(KEYS.user, merged); return merged; },
  }), [user, ready]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

/* ---------------- Delivery area ---------------- */
const AreaCtx = createContext(null);
export const useArea = () => useContext(AreaCtx);
function AreaProvider({ children }) {
  const [area, setAreaState] = useState(null);
  useEffect(() => { storage.getJson(KEYS.area).then(setAreaState); }, []);
  const setArea = (a) => { setAreaState(a); storage.setJson(KEYS.area, a); };
  return <AreaCtx.Provider value={{ area, setArea }}>{children}</AreaCtx.Provider>;
}

/* ---------------- Cart (same model as the website) ---------------- */
export const lineKey = (productId, optionIds = [], note = '') => `${productId}|${[...optionIds].sort().join(',')}|${(note || '').trim()}`;
const EMPTY = { restaurant: null, items: [], notes: '' };
const CartCtx = createContext(null);
export const useCart = () => useContext(CartCtx);
function CartProvider({ children }) {
  const [cart, setCart] = useState(EMPTY);
  const loaded = useRef(false);
  useEffect(() => { storage.getJson(KEYS.cart, EMPTY).then((c) => { setCart(c?.items ? c : EMPTY); loaded.current = true; }); }, []);
  useEffect(() => { if (loaded.current) storage.setJson(KEYS.cart, cart); }, [cart]);

  const pick = (r) => ({ id: r.id, name: r.name, deliveryFee: Number(r.deliveryFee || 0), minOrderAmount: Number(r.minOrderAmount || 0), deliveryMinutes: r.deliveryMinutes, imageUrl: r.imageUrl, logoUrl: r.logoUrl });
  const makeLine = (product, quantity, sel) => {
    const optionIds = sel?.optionIds || [];
    return { key: lineKey(product.id, optionIds, sel?.note), id: product.id, name: product.name, imageUrl: product.imageUrl, quantity,
      price: Number(sel?.unitPrice ?? product.price), optionIds, optionsSummary: sel?.summary || '', note: (sel?.note || '').trim(), ...(product.dailyDate && { dailyDate: product.dailyDate }) };
  };
  const add = async (product, restaurant, quantity = 1, sel = null) => {
    const line = makeLine(product, quantity, sel);
    if (cart.restaurant && cart.restaurant.id !== restaurant.id && cart.items.length) {
      const ok = await confirm({ title: 'تبدأ سلة جديدة؟', message: `سلتك فيها أكل من ${cart.restaurant.name}. لو كمّلت هنفضّيها ونبدأ من ${restaurant.name}.`, confirmText: 'سلة جديدة', danger: true });
      if (!ok) return false;
      setCart({ restaurant: pick(restaurant), items: [line], notes: '' });
      return true;
    }
    setCart((c) => {
      const found = c.items.find((x) => x.key === line.key);
      const items = found ? c.items.map((x) => (x.key === line.key ? { ...x, quantity: Math.min(50, x.quantity + quantity) } : x)) : [...c.items, line];
      return { ...c, restaurant: pick(restaurant), items };
    });
    return true;
  };
  const setQuantity = (key, q) => setCart((c) => {
    const items = q <= 0 ? c.items.filter((x) => x.key !== key) : c.items.map((x) => (x.key === key ? { ...x, quantity: Math.min(50, q) } : x));
    return { ...c, items, restaurant: items.length ? c.restaurant : null };
  });
  const setLineNote = (key, note) => setCart((c) => {
    const line = c.items.find((x) => x.key === key);
    if (!line) return c;
    const updated = { ...line, note: note.trim().slice(0, 200), key: lineKey(line.id, line.optionIds, note) };
    const twin = c.items.find((x) => x.key === updated.key && x.key !== key);
    const items = twin ? c.items.filter((x) => x.key !== key).map((x) => (x.key === twin.key ? { ...x, quantity: Math.min(50, x.quantity + line.quantity) } : x))
      : c.items.map((x) => (x.key === key ? updated : x));
    return { ...c, items };
  });
  const replace = (restaurant, lines) => setCart({ restaurant: pick(restaurant), items: lines, notes: '' });
  const count = cart.items.reduce((s, x) => s + x.quantity, 0);
  const subtotal = cart.items.reduce((s, x) => s + x.quantity * x.price, 0);
  const quantityOf = (productId) => cart.items.filter((x) => x.id === productId).reduce((s, x) => s + x.quantity, 0);
  const value = { ...cart, count, subtotal, add, setQuantity, setLineNote, replace, quantityOf, setNotes: (notes) => setCart((c) => ({ ...c, notes })), clear: () => setCart(EMPTY) };
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function AppProviders({ children }) {
  return <ToastProvider><AuthProvider><AreaProvider><CartProvider>{children}</CartProvider></AreaProvider></AuthProvider></ToastProvider>;
}
