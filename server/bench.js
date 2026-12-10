const { HexIndex, randomDriver } = require('./spatial');
const queries = Array.from({ length: 200 }, (_, i) => randomDriver(i));
const time = fn => { const t = performance.now(); queries.forEach(fn); return (performance.now() - t) / queries.length; };

console.table([1000, 5000, 20000, 100000].map(n => {
  const index = new HexIndex();
  for (let i = 0; i < n; i++) index.upsert(randomDriver(i));
  const linear = time(q => index.linear(q, 5));
  const grid = time(q => index.nearest(q, 5));
  const mismatches = queries.filter(q =>
    index.linear(q, 5).map(d => d.id).join() !== index.nearest(q, 5).results.map(d => d.id).join()).length;
  return { drivers: n, 'linear ms': +linear.toFixed(3), 'grid ms': +grid.toFixed(3),
    speedup: (linear / grid).toFixed(1) + 'x', mismatches };
}));
