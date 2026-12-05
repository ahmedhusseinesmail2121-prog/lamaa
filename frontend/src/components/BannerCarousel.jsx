import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { catalogApi } from '../services/api';
import { Img } from './ui';

/** Admin-managed promo slides. Scroll-snap carousel: swipeable on phones, arrows on desktop, auto-advances unless reduced motion. */
export default function BannerCarousel() {
  const [banners, setBanners] = useState([]);
  const [index, setIndex] = useState(0);
  const track = useRef(null);
  useEffect(() => { catalogApi.banners().then(setBanners).catch(() => {}); }, []);
  const go = (i) => {
    const el = track.current; if (!el || !banners.length) return;
    const next = (i + banners.length) % banners.length;
    el.children[next]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
    setIndex(next);
  };
  useEffect(() => {
    if (banners.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!document.hidden) go(index + 1); }, 6000);
    return () => clearInterval(t);
  }, [banners.length, index]);
  if (!banners.length) return null;

  const slide = (b) => <>
    <Img src={b.imageUrl} alt="" />
    <div className="banner-text"><b>{b.title}</b>{b.subtitle && <span>{b.subtitle}</span>}{b.buttonText && <span className="banner-btn">{b.buttonText}</span>}</div>
  </>;
  return <section className="container banners" aria-roledescription="carousel" aria-label="العروض">
    <div className="banner-track" ref={track} onScroll={(e) => { const w = e.currentTarget.clientWidth; setIndex(Math.round(Math.abs(e.currentTarget.scrollLeft) / w)); }}>
      {banners.map((b, i) => <div key={b.id} className="banner-slide" aria-roledescription="slide" aria-label={`${i + 1} من ${banners.length}`}>
        {b.linkUrl ? (b.linkUrl.startsWith('/') ? <Link to={b.linkUrl}>{slide(b)}</Link> : <a href={b.linkUrl} target="_blank" rel="noopener noreferrer">{slide(b)}</a>) : slide(b)}
      </div>)}
    </div>
    {banners.length > 1 && <>
      <button className="banner-nav prev" aria-label="السابق" onClick={() => go(index - 1)}><ChevronRight size={20} /></button>
      <button className="banner-nav next" aria-label="التالي" onClick={() => go(index + 1)}><ChevronLeft size={20} /></button>
      <div className="banner-dots">{banners.map((b, i) => <button key={b.id} aria-label={`عرض ${i + 1}`} aria-current={i === index} className={i === index ? 'active' : ''} onClick={() => go(i)} />)}</div>
    </>}
  </section>;
}
