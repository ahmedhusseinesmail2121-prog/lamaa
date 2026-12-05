import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';

function FitMap({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 15);
    else if (points.length > 1) map.fitBounds(points, { padding: [36, 36], maxZoom: 15 });
  }, [map, points]);
  return null;
}

export default function LiveTrackingMap({ courier, destination, restaurant }) {
  const [route, setRoute] = useState(null);
  const [routeError, setRouteError] = useState('');
  const lastRouteRequestRef = useRef(0);
  const courierPoint = courier?.latitude != null && courier?.longitude != null
    ? [Number(courier.latitude), Number(courier.longitude)] : null;
  const destinationPoint = destination?.latitude != null && destination?.longitude != null
    ? [Number(destination.latitude), Number(destination.longitude)] : null;
  const restaurantPoint = restaurant?.latitude != null && restaurant?.longitude != null
    ? [Number(restaurant.latitude), Number(restaurant.longitude)] : null;
  const points = useMemo(() => [courierPoint, destinationPoint, restaurantPoint].filter(Boolean),
    [courierPoint?.[0], courierPoint?.[1], destinationPoint?.[0], destinationPoint?.[1], restaurantPoint?.[0], restaurantPoint?.[1]]);

  useEffect(() => {
    if (!courierPoint || !destinationPoint) { setRoute(null); setRouteError(''); return; }
    if (Date.now() - lastRouteRequestRef.current < 30000) return;
    lastRouteRequestRef.current = Date.now();
    const controller = new AbortController();
    const coords = `${courierPoint[1]},${courierPoint[0]};${destinationPoint[1]},${destinationPoint[0]}`;
    fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('تعذر حساب المسار'); return response.json(); })
      .then(data => {
        const selected = data.routes?.[0];
        if (!selected) throw new Error('لا يوجد مسار متاح بين الموقعين');
        setRoute({ positions: selected.geometry.coordinates.map(([lng, lat]) => [lat, lng]), distanceKm: selected.distance / 1000, durationMinutes: Math.max(1, Math.round(selected.duration / 60)) });
        setRouteError('');
      })
      .catch(error => { if (error.name !== 'AbortError') { setRoute(null); setRouteError('تعذر حساب المسار حاليًا؛ تظهر المواقع على الخريطة دون مسار.'); } });
    return () => controller.abort();
  }, [courierPoint?.[0], courierPoint?.[1], destinationPoint?.[0], destinationPoint?.[1]]);

  if (!points.length) return <div className="map-unavailable">لم تُسجل إحداثيات موقع التسليم بعد. يمكن للعميل تحديد موقعه عند إنشاء الطلب.</div>;
  const center = points[0];
  return <section className="live-map-panel" dir="rtl">
    <div className="live-map-heading"><b>خريطة التوصيل</b>{route && <span>حوالي {route.distanceKm.toFixed(1)} كم · {route.durationMinutes} دقيقة</span>}</div>
    <MapContainer center={center} zoom={13} scrollWheelZoom={false} className="live-map">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <FitMap points={points}/>
      {courierPoint && <CircleMarker center={courierPoint} radius={10} pathOptions={{ color: '#fff', weight: 3, fillColor: '#E5341B', fillOpacity: 1 }}><Popup>موقع المندوب</Popup></CircleMarker>}
      {destinationPoint && <CircleMarker center={destinationPoint} radius={10} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2A1A1F', fillOpacity: 1 }}><Popup>عنوان التسليم</Popup></CircleMarker>}
      {restaurantPoint && <CircleMarker center={restaurantPoint} radius={8} pathOptions={{ color: '#fff', weight: 2, fillColor: '#FFB627', fillOpacity: 1 }}><Popup>{restaurant?.name || 'المطعم'}</Popup></CircleMarker>}
      {route && <Polyline positions={route.positions} pathOptions={{ color: '#E5341B', weight: 5, opacity: .85 }} />}
    </MapContainer>
    <div className="map-legend"><span><i className="legend-courier"/> المندوب</span><span><i className="legend-destination"/> عنوان التسليم</span><span><i className="legend-restaurant"/> المطعم</span></div>
    {routeError && <small className="muted">{routeError}</small>}
    <small className="map-disclaimer">الخريطة وبيانات المسار من OpenStreetMap وOSRM؛ وقت الوصول تقديري وقد يختلف عن حركة المرور الفعلية.</small>
  </section>;
}
