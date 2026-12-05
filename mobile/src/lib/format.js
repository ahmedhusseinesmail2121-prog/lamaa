const moneyFmt = new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat('ar-EG');

export const money = (n) => `${moneyFmt.format(Number(n || 0))} ج.م`;
export const num = (n) => numFmt.format(Number(n || 0));
export const rating = (n) => Number(n || 0).toLocaleString('ar-EG', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const dateTime = (v) => (v ? new Date(v).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const dateOnly = (v) => (v ? new Date(v).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) : '—');
export const timeOnly = (v) => (v ? new Date(v).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '—');

export function timeAgo(v) {
  if (!v) return '';
  const diff = (Date.now() - new Date(v).getTime()) / 1000;
  if (diff < 60) return 'دلوقتي';
  if (diff < 3600) return `من ${num(Math.floor(diff / 60))} دقيقة`;
  if (diff < 86400) return `من ${num(Math.floor(diff / 3600))} ساعة`;
  if (diff < 86400 * 7) return `من ${num(Math.floor(diff / 86400))} يوم`;
  return dateOnly(v);
}

export const STATUS = {
  AwaitingPayment: { label: 'مستني الدفع', short: 'دفع', tone: 'muted' },
  Pending: { label: 'مستني المحل', short: 'جديد', tone: 'saffron' },
  Accepted: { label: 'المحل قبل الطلب', short: 'مقبول', tone: 'info' },
  Preparing: { label: 'بيتحضّر', short: 'بيتحضّر', tone: 'info' },
  ReadyForPickup: { label: 'جاهز للاستلام', short: 'جاهز', tone: 'violet' },
  OutForDelivery: { label: 'في الطريق إليك', short: 'في الطريق', tone: 'chili' },
  Delivered: { label: 'اتوصل', short: 'اتوصل', tone: 'herb' },
  Cancelled: { label: 'اتلغى', short: 'ملغي', tone: 'muted' },
};
export const statusLabel = (s) => STATUS[s]?.label || s;
export const OPEN_STATUSES = ['AwaitingPayment', 'Pending', 'Accepted', 'Preparing', 'ReadyForPickup', 'OutForDelivery'];
export const PROGRESS_STEPS = ['Pending', 'Accepted', 'Preparing', 'ReadyForPickup', 'OutForDelivery', 'Delivered'];

export const PAYMENT = { CashOnDelivery: 'كاش عند الاستلام', Wallet: 'محفظة لَمّة', Card: 'بطاقة بنكية', MobileWallet: 'محفظة موبايل' };
export const PAYMENT_STATUS = { Pending: 'لسه مدفعش', Paid: 'مدفوع', Refunded: 'اترجع', RefundPending: 'جاري الاسترجاع', RefundFailed: 'الاسترجاع بيتراجع يدويًا', Failed: 'الدفع فشل' };


export const isPhone = (v) => /^(\+?20|0)?1[0125]\d{8}$/.test(String(v || '').replace(/[\s-]/g, ''));

export function offerText(o) {
  if (o.description) return o.description;
  return o.discountType === 'Percentage' ? `خصم ${num(o.discountValue)}%` : `خصم ${money(o.discountValue)}`;
}
