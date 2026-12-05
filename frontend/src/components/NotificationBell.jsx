import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { notificationsApi, connectNotifications } from '../services/api';
import { useAuth, useToast } from '../context/AppProviders';
import { timeAgo, num } from '../lib/format';

export default function NotificationBell() {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState({ items: [], unreadCount: 0 });
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const wrap = useRef(null);
  const refresh = () => notificationsApi.list().then(setData).catch(() => {});

  useEffect(() => {
    if (!user) return;
    refresh();
    let connection; let alive = true;
    connectNotifications((item) => {
      if (!alive) return;
      setData((old) => ({ items: [item, ...old.items].slice(0, 30), unreadCount: old.unreadCount + 1 }));
      toast.info(item.title);
    }).then((c) => { connection = c; }).catch(() => {});
    return () => { alive = false; connection?.stop(); };
  }, [user?.id]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!user) return null;
  const markAll = async () => { await notificationsApi.markAllRead().catch(() => {}); setData((o) => ({ ...o, unreadCount: 0, items: o.items.map((x) => ({ ...x, isRead: true })) })); };
  const openItem = async (item) => {
    if (!item.isRead) {
      notificationsApi.markRead(item.id).catch(() => {});
      setData((o) => ({ ...o, unreadCount: Math.max(0, o.unreadCount - 1), items: o.items.map((x) => (x.id === item.id ? { ...x, isRead: true } : x)) }));
    }
    setOpen(false);
    if (item.link) navigate(item.link);
  };

  return <div className="notif" ref={wrap}>
    <button className="icon-btn" aria-label={`الإشعارات${data.unreadCount ? `، ${data.unreadCount} جديدة` : ''}`} aria-expanded={open} onClick={() => { setOpen((v) => !v); if (!open) refresh(); }}>
      <Bell size={20} />{data.unreadCount > 0 && <span className="notif-dot">{data.unreadCount > 99 ? '99+' : num(data.unreadCount)}</span>}
    </button>
    {open && <div className="notif-panel">
      <div className="notif-head"><b>الإشعارات</b>{data.unreadCount > 0 && <button className="link-btn" onClick={markAll}><CheckCheck size={15} /> علّم الكل مقروء</button>}</div>
      <div className="notif-list">
        {data.items.length === 0 ? <p className="notif-empty">مفيش إشعارات لسه. هنبلغك هنا بكل جديد في طلباتك.</p>
          : data.items.map((item) => <button key={item.id} className={`notif-item ${item.isRead ? '' : 'unread'}`} onClick={() => openItem(item)}>
            <b>{item.title}</b><span>{item.message}</span><small>{timeAgo(item.createdAtUtc)}</small>
          </button>)}
      </div>
    </div>}
  </div>;
}
