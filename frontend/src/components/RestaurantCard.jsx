import { typeInfo } from '../lib/storeTypes';
import { Link } from 'react-router-dom';
import { Heart, Star, Clock3, Bike } from 'lucide-react';
import { CuisineImg, Logo, colorFor } from './ui';
import { useAuth, useToast } from '../context/AppProviders';
import { money, num, rating } from '../lib/format';

export function RestaurantMeta({ r }) {
  return <div className="r-meta">
    <span className="r-rating"><Star size={14} />{r.ratingCount > 0 ? <>{rating(r.rating)} <small>({num(r.ratingCount)})</small></> : 'جديد'}</span>
    <span><Clock3 size={14} />{num(r.deliveryMinutes)} د</span>
    <span><Bike size={14} />{Number(r.deliveryFee) === 0 ? <b className="free">توصيل مجاني</b> : money(r.deliveryFee)}</span>
  </div>;
}

/** Shown when a store has no cover photo: its name and type icon on its own color. */
function CoverPlaceholder({ r }) {
  const Icon = typeInfo(r.storeType).icon;
  return <div className="img-fallback r-ph" style={{ background: colorFor(r.name) }} aria-hidden="true"><Icon /><b>{r.name}</b></div>;
}

export default function RestaurantCard({ restaurant: r, compact = false }) {
  const { user, favorites, toggleFavorite } = useAuth();
  const toast = useToast();
  const fav = favorites.has(r.id);
  const onFav = async (e) => {
    e.preventDefault();
    if (!user) return toast.info('سجّل دخولك عشان تحفظ محلاتك المفضلة');
    const added = await toggleFavorite(r.id);
    toast.success(added ? `${r.name} اتضاف للمفضلة` : `${r.name} اتشال من المفضلة`);
  };
  return <Link to={`/r/${r.id}`} className={`r-card ${!r.isOpen ? 'is-closed' : ''} ${compact ? 'r-card-compact' : ''}`}>
    <div className="r-cover">
      <CuisineImg category={r.category} src={r.imageUrl} alt="" fallback={<CoverPlaceholder r={r} />} />
      {!r.isOpen && <span className="r-closed">{r.nextOpening || 'مقفول دلوقتي'}</span>}
      {r.offer && <span className="r-offer">{r.offer}</span>}
      {r.storeType && r.storeType !== 'Restaurant' && <span className="r-type">{typeInfo(r.storeType).one}</span>}
      {user?.role === 'Customer' || !user ? <button className={`fav-btn ${fav ? 'on' : ''}`} aria-label={fav ? 'شيل من المفضلة' : 'ضيف للمفضلة'} aria-pressed={fav} onClick={onFav}><Heart size={18} /></button> : null}
    </div>
    <div className="r-body">
      <div className="r-title">
        <Logo restaurant={r} size={42} className="r-logo" />
        <div><h3>{r.name}</h3><p><span>{r.category}</span>{r.minOrderAmount > 0 && <span className="r-min">أقل طلب {money(r.minOrderAmount)}</span>}</p></div>
      </div>
      <RestaurantMeta r={r} />
    </div>
  </Link>;
}

export function RestaurantCardSkeleton() {
  return <div className="r-card r-skel"><div className="r-cover skeleton" /><div className="r-body"><span className="skeleton" style={{ height: 18, width: '60%' }} /><span className="skeleton" style={{ height: 14, width: '80%' }} /></div></div>;
}
