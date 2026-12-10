const express = require('express'), cors = require('cors'), mongoose = require('mongoose');
const h3 = require('h3-js'), redis = require('./redis');
const { distance, RES, EDGE } = require('./spatial');

const Ride = mongoose.model('Ride', new mongoose.Schema({
  driverId: String, pickup: { lat: Number, lng: Number },
  status: { type: String, default: 'active' },
}, { timestamps: true }));

async function getDriver(id, from) {
  const h = await redis.hGetAll('d:' + id);
  const d = { id, name: 'Driver ' + id.slice(1), vehicle: h.vehicle, lat: +h.lat, lng: +h.lng };
  return { ...d, distance: distance(from, d) };
}

async function nearest(q, k) {
  const origin = h3.latLngToCell(q.lat, q.lng, RES);
  const seen = new Set(), found = new Map();
  let ring = 0;
  for (; ring <= 40; ring++) {
    const fresh = h3.gridDisk(origin, ring).filter(c => !seen.has(c));
    fresh.forEach(c => seen.add(c));
    let ids = (await Promise.all(fresh.map(c => redis.sMembers('c:' + c)))).flat();
    if (ids.length) {
      const busy = await redis.smIsMember('busy', ids);
      ids = ids.filter((_, i) => !busy[i]);
      for (const d of await Promise.all(ids.map(id => getDriver(id, q)))) found.set(d.id, d);
    }
    const sorted = [...found.values()].sort((a, b) => a.distance - b.distance);
    if (sorted.length >= k && sorted[k - 1].distance <= ring * EDGE * 0.8) break;
  }
  const sorted = [...found.values()].sort((a, b) => a.distance - b.distance);
  return { results: sorted.slice(0, k), checked: found.size, ring, cells: [...seen].slice(0, 721) }; // cap what the map draws
}

const app = express();
app.use(cors(), express.json());
const point = o => {
  const p = { lat: Number(o.lat), lng: Number(o.lng) };
  if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180))
    throw Object.assign(new Error('Invalid location'), { status: 400 });
  return p;
};
const wrap = fn => (req, res) => fn(req, res).catch(e => res.status(e.status || 500).json({ error: e.message }));

app.get('/api/nearest', wrap(async (req, res) => {
  const q = point(req.query), k = Math.min(Math.max(parseInt(req.query.k) || 5, 1), 20);
  const t = performance.now();
  const out = await nearest(q, k);
  res.json({ ...out, ms: performance.now() - t });
}));

app.post('/api/rides', wrap(async (req, res) => {
  const pickup = point(req.body);
  for (const driver of (await nearest(pickup, 5)).results) {
    if (driver.distance > 5000 || !await redis.sAdd('busy', driver.id)) continue; // atomic claim
    try {
      const ride = await Ride.create({ driverId: driver.id, pickup });
      await redis.hSet('targets', driver.id, JSON.stringify(pickup));
      return res.json({ rideId: ride.id, driver });
    } catch (e) { await redis.sRem('busy', driver.id); throw e; }
  }
  res.status(404).json({ error: 'No driver available within 5 km' });
}));

app.get('/api/rides/:id', wrap(async (req, res) => {
  const ride = await Ride.findById(req.params.id);
  if (!ride) return res.status(404).json({ error: 'Ride not found' });
  res.json({ rideId: ride.id, driver: await getDriver(ride.driverId, ride.pickup) });
}));

app.post('/api/rides/:id/end', wrap(async (req, res) => {
  const ride = await Ride.findOneAndUpdate({ _id: req.params.id, status: 'active' }, { status: 'done' });
  if (!ride) return res.status(404).json({ error: 'Ride not found' });
  await redis.hDel('targets', ride.driverId);
  await redis.sRem('busy', ride.driverId);
  res.json({ ok: true });
}));

(async () => {
  await redis.connect();
  await mongoose.connect(process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/hexride');
  app.listen(4000, () => console.log('API on http://localhost:4000'));
})().catch(e => { console.error('Startup failed. Are Redis and MongoDB running?', e.message); process.exit(1); });
