import { api } from '../services/api';

const toKey = (s) => { const b = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) || navigator.serviceWorker.register('/sw.js');
}

/** 'unsupported' | 'denied' | 'on' | 'off' */
export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('المتصفح ده مش بيدعم الإشعارات. على آيفون: ضيف الموقع للشاشة الرئيسية الأول.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('لازم تسمح بالإشعارات من إعدادات المتصفح.');
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const { data } = await api.get('/push/public-key');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(data.publicKey) });
  await api.post('/push/subscribe', sub.toJSON());
  return sub;
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  if (!sub) return;
  await api.post('/push/unsubscribe', sub.toJSON()).catch(() => {});
  await sub.unsubscribe();
}

export const testPush = () => api.post('/push/test');
