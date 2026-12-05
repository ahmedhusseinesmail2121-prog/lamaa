// Location helpers shared by the address screen and the delivery-area picker.
import { Platform } from 'react-native';
import * as Location from 'expo-location';

const OSM = 'https://nominatim.openstreetmap.org';
// Browsers identify themselves; native requests need a User-Agent for OpenStreetMap's usage policy.
const osmHeaders = Platform.OS === 'web' ? {} : { 'User-Agent': 'food-delivery-app/1.0' };

async function osm(path, params) {
  const query = new URLSearchParams({ format: 'jsonv2', 'accept-language': 'ar', addressdetails: '1', ...params });
  const res = await fetch(`${OSM}/${path}?${query}`, { headers: osmHeaders });
  if (!res.ok) throw new Error(`geocoder ${res.status}`);
  return res.json();
}

/** The device position. Throws an Error whose message is 'denied' or 'unavailable'. */
export async function currentPosition() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') throw new Error('denied');
  let timer;
  try {
    const p = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('unavailable')), 20000); }),
    ]);
    return p.coords;
  } catch (e) {
    throw new Error(e?.code === 1 ? 'denied' : 'unavailable');
  } finally { clearTimeout(timer); }
}

export const locationError = (e) => (e?.message === 'denied'
  ? 'اسمح بالوصول للموقع من إعدادات المتصفح أو الموبايل، أو حدد المكان على الخريطة.'
  : 'مقدرناش نحدد موقعك. دوّر على المكان أو حدده على الخريطة.');

/** Street, building and district names at a point. The phone's geocoder on native, OpenStreetMap on web. */
export async function reverseGeocode(latitude, longitude) {
  if (Platform.OS !== 'web') {
    const [r] = await Location.reverseGeocodeAsync({ latitude, longitude });
    if (!r) return null;
    return {
      street: r.street || '', building: r.streetNumber || '',
      names: [r.district, r.subregion, r.city].filter(Boolean),
      text: [r.street, r.district || r.subregion, r.city].filter(Boolean).join('، '),
    };
  }
  const r = await osm('reverse', { lat: String(latitude), lon: String(longitude), zoom: '18' });
  const a = r?.address;
  if (!a) return null;
  const names = [a.neighbourhood, a.quarter, a.suburb, a.city_district, a.village, a.town, a.city, a.county].filter(Boolean);
  return { street: a.road || '', building: a.house_number || '', names, text: [a.road, names[0], a.city || a.town || a.state].filter(Boolean).join('، ') };
}

/** Places in Egypt matching a typed query. Call on submit only (OpenStreetMap forbids search-as-you-type). */
export async function searchPlaces(q) {
  const rows = await osm('search', { q, countrycodes: 'eg', limit: '5' });
  return rows.map((r) => {
    const [title, ...rest] = r.display_name.split(/[,،]\s*/);
    return { id: String(r.place_id), latitude: Number(r.lat), longitude: Number(r.lon), title, sub: rest.slice(0, 3).join('، ') };
  });
}

const plain = (s) => s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/^(حي|قسم|مدينه)\s+/, '').trim();

function km(a, b, c, d) {
  const rad = Math.PI / 180;
  const x = (d - b) * rad * Math.cos(((a + c) / 2) * rad);
  const y = (c - a) * rad;
  return Math.sqrt(x * x + y * y) * 6371;
}

/** The delivery area for a point: by name first, otherwise the nearest area centre within 4 km. */
export function matchArea(areas, geo, latitude, longitude) {
  for (const name of geo?.names || []) {
    const n = plain(name);
    const hit = n && areas.find((a) => n.includes(plain(a.name)));
    if (hit) return hit;
  }
  let best = null; let distance = 4;
  for (const a of areas) {
    if (a.latitude == null || a.longitude == null) continue;
    const d = km(latitude, longitude, Number(a.latitude), Number(a.longitude));
    if (d < distance) { best = a; distance = d; }
  }
  return best;
}
