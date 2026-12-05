import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Txt } from './ui';
import { useColors } from '../lib/theme';
import { SITE_URL } from '../lib/config';

const MAP_BASE_URL = SITE_URL.startsWith('https') ? SITE_URL : 'https://lamma.app';
const isWeb = Platform.OS === 'web';

/**
 * Free map: OpenStreetMap tiles drawn by Leaflet (no Google Maps key or billing).
 * It runs in a WebView on phones and in an iframe in the browser.
 * mode="track": shows markers (courier / home / restaurant) that move when `points` changes.
 * mode="pick": the parent draws a fixed pin in the middle; onCenter(lat, lng) fires when the map stops moving.
 * ref: goTo(lat, lng, zoom) and showMe(lat, lng, accuracy) for the "you are here" dot.
 */
const html = (center, zoom, mode) => `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>html,body,#m{margin:0;height:100%;background:#F3EDE4}.mk{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;color:#fff;font:700 14px sans-serif;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)}</style>
</head><body><div id="m"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>
var map=L.map('m',{zoomControl:false,attributionControl:true}).setView([${center[0]},${center[1]}],${zoom});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
var marks={};var colors={courier:'#E5341B',home:'#2A1A1F',restaurant:'#1E8E5A'};var letters={courier:'م',home:'ب',restaurant:'ط'};
function icon(k){return L.divIcon({className:'',html:'<div class="mk" style="background:'+colors[k]+'">'+letters[k]+'</div>',iconSize:[30,30],iconAnchor:[15,15]});}
function send(o){var s=JSON.stringify(o);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else window.parent.postMessage(s,'*');}
window.update=function(points,fit){var ll=[];Object.keys(points).forEach(function(k){var p=points[k];if(!p){if(marks[k]){map.removeLayer(marks[k]);delete marks[k];}return;}
 if(marks[k])marks[k].setLatLng([p.lat,p.lng]);else marks[k]=L.marker([p.lat,p.lng],{icon:icon(k)}).addTo(map);ll.push([p.lat,p.lng]);});
 if(fit&&ll.length>1)map.fitBounds(ll,{padding:[50,50],maxZoom:16});else if(fit&&ll.length===1)map.setView(ll[0],16);};
window.goTo=function(lat,lng,z){map.setView([lat,lng],z||17);};
var dot,ring;window.showMe=function(lat,lng,acc){if(dot){map.removeLayer(dot);map.removeLayer(ring);}
 ring=L.circle([lat,lng],{radius:acc||0,color:'#2563EB',weight:1,fillOpacity:.1,interactive:false}).addTo(map);
 dot=L.circleMarker([lat,lng],{radius:7,color:'#fff',weight:3,fillColor:'#2563EB',fillOpacity:1,interactive:false}).addTo(map);};
${mode === 'pick' ? "L.control.zoom({position:'topleft'}).addTo(map);map.on('click',function(e){map.panTo(e.latlng);});map.on('moveend',function(){var c=map.getCenter();send({type:'center',lat:c.lat,lng:c.lng});});" : ''}
send({type:'ready'});
</script></body></html>`;

const OsmMap = forwardRef(function OsmMap({ center = [30.0444, 31.2357], zoom = 13, mode = 'track', points, onCenter, onReady, style }, ref) {
  const c = useColors();
  const web = useRef(null);
  const frame = useRef(null);
  const ready = useRef(false);
  const queue = useRef([]);
  const [slow, setSlow] = useState(false);
  // The page is built once; later changes are sent to it as commands.
  const [page] = useState(() => html(center, zoom, mode));

  const run = (name, ...args) => {
    if (!ready.current) { queue.current.push([name, args]); return; }
    if (isWeb) frame.current?.contentWindow?.[name]?.(...args);
    else web.current?.injectJavaScript(`${name}(${args.map((a) => JSON.stringify(a) ?? 'undefined').join(',')});true;`);
  };
  useImperativeHandle(ref, () => ({
    goTo: (lat, lng, z) => run('goTo', lat, lng, z || 17),
    showMe: (lat, lng, accuracy) => run('showMe', lat, lng, accuracy || 0),
  }));
  useEffect(() => { if (ready.current && points) run('update', points, false); }, [JSON.stringify(points)]); // eslint-disable-line react-hooks/exhaustive-deps

  const handle = (data) => {
    let msg; try { msg = JSON.parse(data); } catch { return; }
    if (msg.type === 'ready') {
      ready.current = true; setSlow(false); onReady?.();
      if (points) run('update', points, true);
      queue.current.splice(0).forEach(([name, args]) => run(name, ...args));
    }
    if (msg.type === 'center') onCenter?.(msg.lat, msg.lng);
  };
  const handler = useRef(handle);
  useEffect(() => { handler.current = handle; });
  useEffect(() => {
    const t = setTimeout(() => { if (!ready.current) setSlow(true); }, 12000);
    if (!isWeb) return () => clearTimeout(t);
    const listen = (e) => { if (e.source === frame.current?.contentWindow) handler.current(e.data); };
    window.addEventListener('message', listen);
    return () => { clearTimeout(t); window.removeEventListener('message', listen); };
  }, []);

  return <View style={[{ overflow: 'hidden', backgroundColor: c.surface2 }, style]}>
    {isWeb
      ? <iframe ref={frame} srcDoc={page} title="map" style={{ border: 0, width: '100%', height: '100%' }} />
      // OSM's tile policy needs a Referer, so the page gets a real base URL.
      : <WebView ref={web} source={{ html: page, baseUrl: MAP_BASE_URL }} originWhitelist={['*']} javaScriptEnabled domStorageEnabled nestedScrollEnabled
        style={{ flex: 1, backgroundColor: 'transparent' }} setSupportMultipleWindows={false} onMessage={(e) => handle(e.nativeEvent.data)} />}
    {slow && <View pointerEvents="none" style={{ position: 'absolute', left: 12, right: 12, top: 12, backgroundColor: c.surface, borderRadius: 12, padding: 10 }}>
      <Txt size={13} center color={c.chili}>الخريطة مش بتحمّل. اتأكد إن النت شغال.</Txt></View>}
  </View>;
});
export default OsmMap;
