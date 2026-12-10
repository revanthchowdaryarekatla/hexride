// Plays the role of 100,000 driver phones sending their location.
const h3 = require('h3-js'), redis = require('./redis');
const { randomDriver, distance, RES } = require('./spatial');
const TOTAL = 100000, BATCH = 5000, SPEED = 15; // metres per second

function move(d, dt, target) {
  let step = SPEED * dt;
  if (target) { // booked: head to the pickup
    const left = distance(d, target), f = left ? Math.min(step / left, 1) : 0;
    d.lat += (target.lat - d.lat) * f;
    d.lng += (target.lng - d.lng) * f;
    return;
  }
  if (Math.random() < 0.1) d.heading += Math.random() - 0.5;
  if (d.lat < 17.30 || d.lat > 17.55 || d.lng < 78.35 || d.lng > 78.75)
    d.heading = Math.atan2(17.425 - d.lat, 78.55 - d.lng);
  d.lat += Math.sin(d.heading) * step / 111000;
  d.lng += Math.cos(d.heading) * step / 106000;
}

(async () => {
  await redis.connect();
  const drivers = [];
  for (let i = 0; i < TOTAL; i += BATCH) {
    const batch = Array.from({ length: BATCH }, (_, j) => randomDriver(i + j));
    const saved = await Promise.all(batch.map(d => redis.hGetAll('d:' + d.id)));
    batch.forEach((d, j) => {
      const s = saved[j];
      if (s.cell) Object.assign(d, { lat: +s.lat, lng: +s.lng, cell: s.cell });
      d.heading = Math.random() * 2 * Math.PI;
      drivers.push(d);
    });
  }
  console.log(`Moving ${TOTAL} drivers`);
  let last = Date.now();
  while (true) {
    const dt = Math.min((Date.now() - last) / 1000, 6);
    last = Date.now();
    const targets = await redis.hGetAll('targets');
    for (let i = 0; i < TOTAL; i += BATCH) {
      const tx = redis.multi();
      for (const d of drivers.slice(i, i + BATCH)) {
        move(d, dt, targets[d.id] && JSON.parse(targets[d.id]));
        const cell = h3.latLngToCell(d.lat, d.lng, RES);
        if (cell !== d.cell) {
          if (d.cell) tx.sRem('c:' + d.cell, d.id);
          tx.sAdd('c:' + cell, d.id);
          d.cell = cell;
        }
        tx.hSet('d:' + d.id, { lat: d.lat, lng: d.lng, vehicle: d.vehicle, cell });
      }
      await tx.exec();
    }
    console.log(`Updated in ${Date.now() - last} ms`);
    await new Promise(r => setTimeout(r, Math.max(3000 - (Date.now() - last), 50)));
  }
})();
