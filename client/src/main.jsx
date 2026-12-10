import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import L from 'leaflet';
import { cellToBoundary } from 'h3-js';
import 'leaflet/dist/leaflet.css';
import './style.css';

const ICON = { Bike: '🏍️', Auto: '🛺', Cab: '🚕' };
const icon = (html, cls) => L.divIcon({ html, className: cls, iconSize: [34, 34] });

async function api(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Cannot reach the API. Is npm start running?');
  return data;
}

function App() {
  const el = useRef(), map = useRef(), layer = useRef(), pins = useRef(new Map());
  const [pickup, setPickup] = useState({ lat: 17.455, lng: 78.666 });
  const [k, setK] = useState(5);
  const [data, setData] = useState(null);
  const [ride, setRide] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const locked = useRef(false);
  locked.current = !!ride || pending;

  useEffect(() => {
    map.current = L.map(el.current).setView([pickup.lat, pickup.lng], 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    map.current.on('click', e => { if (!locked.current) setPickup(e.latlng.wrap()); });
    return () => map.current.remove();
  }, []);

  const rideId = ride?.rideId;
  useEffect(() => {
    let live = true, timer;
    const load = async () => {
      try {
        const d = await api(rideId ? `/api/rides/${rideId}` : `/api/nearest?lat=${pickup.lat}&lng=${pickup.lng}&k=${k}`);
        if (live) { (rideId ? setRide : setData)(d); setError(e => e.startsWith('Cannot reach') ? '' : e); }
      } catch (e) { if (live) setError(e.message); }
      if (live) timer = setTimeout(load, 3000);
    };
    load();
    return () => { live = false; clearTimeout(timer); };
  }, [pickup, k, rideId]);

  useEffect(() => {
    const g = layer.current;
    g.clearLayers();
    if (!ride) data?.cells.forEach(c => L.polygon(cellToBoundary(c),
      { color: '#4b3fd1', weight: 1, fillOpacity: 0.06, interactive: false }).addTo(g));
    const top = ride ? [ride.driver] : data?.results || [];
    const all = top; // only the nearest k are drawn
    const ids = new Set(all.map(d => d.id));
    pins.current.forEach((m, id) => { if (!ids.has(id)) { m.remove(); pins.current.delete(id); } });
    all.forEach((d, i) => {
      const cls = i ? 'pin' : 'pin best';
      let m = pins.current.get(d.id);
      if (m && m.options.icon.options.className !== cls) { m.remove(); m = null; }
      if (!m) {
        m = L.marker([d.lat, d.lng], { icon: L.divIcon({ className: cls, html: ICON[d.vehicle],
          iconSize: [34, 34] }) }).bindTooltip(d.name).addTo(map.current);
        pins.current.set(d.id, m);
      }
      m.setLatLng([d.lat, d.lng]);
    });
    top.forEach((d, i) => L.polyline([[pickup.lat, pickup.lng], [d.lat, d.lng]],
      { color: '#17133a', weight: i ? 1 : 3, dashArray: '6' }).addTo(g));
    L.marker([pickup.lat, pickup.lng], { icon: icon('📍', 'me') }).addTo(g);
  }, [data, pickup, ride]);

  async function act() {
    setError('');
    setPending(true);
    try {
      if (ride) { await api(`/api/rides/${ride.rideId}/end`, { method: 'POST' }); setRide(null); }
      else setRide(await api('/api/rides', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pickup) }));
    } catch (e) { setError(e.message); }
    setPending(false);
  }
  const locate = () => navigator.geolocation.getCurrentPosition(
    p => { const at = { lat: p.coords.latitude, lng: p.coords.longitude }; setPickup(at); map.current.setView(at, 14); },
    () => setError('Location is blocked. Click the map to set your pickup.'));
  const list = ride ? [ride.driver] : data?.results || [];

  return <main>
    <aside>
      <h1>⬢ HexRide</h1>
      <p>{ride ? 'Your driver is booked.' : 'Click the map to set your pickup.'}</p>
      {!ride && <>
        <button className="ghost" onClick={locate}>Use my location</button>
        <label>Drivers to show: {k}<input type="range" min="1" max="10" value={k} onChange={e => setK(+e.target.value)} /></label>
      </>}
      <ul>{list.map(d => <li key={d.id}>
        <span>{ICON[d.vehicle]}</span><div><b>{d.name}</b><small>{d.vehicle}</small></div>
        <em>{(d.distance / 1000).toFixed(2)} km</em></li>)}</ul>
      {error && <p role="alert">{error}</p>}
      <button disabled={pending || (!ride && !list.length)} onClick={act}>{ride ? 'End ride' : 'Book nearest driver'}</button>
      {data && !ride && <footer>Redis hex query: {data.ms.toFixed(1)} ms, {data.checked} of 100,000 drivers checked, {data.ring} rings</footer>}
    </aside>
    <div ref={el} className="map" />
  </main>;
}
createRoot(document.getElementById('root')).render(<App />);
