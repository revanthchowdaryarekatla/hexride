const h3 = require('h3-js');
const RES = 9; // hexagon edge is roughly 0.2 km
const EDGE = h3.getHexagonEdgeLengthAvg(RES, 'm');

function distance(a, b) { // haversine, metres
  const r = Math.PI / 180;
  const x = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(x));
}
const top = (list, k) => list.sort((a, b) => a.distance - b.distance).slice(0, k);

class HexIndex {
  cells = new Map();   // cell -> Set of drivers
  drivers = new Map(); // id -> driver
  upsert(d) {
    const cell = h3.latLngToCell(d.lat, d.lng, RES);
    if (this.drivers.has(d.id) && d.cell === cell) return;
    this.remove(d.id);
    d.cell = cell;
    if (!this.cells.has(cell)) this.cells.set(cell, new Set());
    this.cells.get(cell).add(d);
    this.drivers.set(d.id, d);
  }
  remove(id) {
    const d = this.drivers.get(id);
    if (!d) return;
    const set = this.cells.get(d.cell);
    set.delete(d);
    if (!set.size) this.cells.delete(d.cell);
    this.drivers.delete(id);
  }
  nearest(q, k, maxRing = 60) {
    const origin = h3.latLngToCell(q.lat, q.lng, RES);
    const seen = new Set(), found = [];
    let ring = 0;
    for (; ring <= maxRing; ring++) {
      for (const cell of h3.gridDisk(origin, ring)) {
        if (seen.has(cell)) continue;
        seen.add(cell);
        for (const d of this.cells.get(cell) || []) found.push({ ...d, distance: distance(q, d) });
      }
      if (found.length >= this.drivers.size) break;
      // Stop only when no unsearched cell can hold a closer driver
      // (0.8 is a safety margin for H3 cell distortion).
      if (found.length >= k) {
        top(found, found.length);
        if (found[k - 1].distance <= ring * EDGE * 0.8) break;
      }
    }
    return { results: top(found, k), ring, checked: found.length, cells: [...seen] };
  }
  linear(q, k) {
    return top([...this.drivers.values()].map(d => ({ ...d, distance: distance(q, d) })), k);
  }
}

const randomDriver = i => ({
  id: 'D' + i, name: 'Driver ' + i, vehicle: ['Bike', 'Auto', 'Cab'][i % 3],
  lat: 17.30 + Math.random() * 0.25, lng: 78.35 + Math.random() * 0.40,
});
module.exports = { HexIndex, randomDriver, distance, RES, EDGE };
