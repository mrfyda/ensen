// Degrees to metres of the national grid.

/** ETRS89 / PT-TM06, as tools/network.py has it. */
export function project(lat: number, lon: number): [x: number, y: number] {
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), n = f / (2 - f), rad = Math.PI / 180, A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const alpha = [n / 2 - (2 * n ** 2) / 3 + (5 * n ** 3) / 16, (13 * n ** 2) / 48 - (3 * n ** 3) / 5, (61 * n ** 3) / 240], e = Math.sqrt(e2);
  const tm = (la: number, lo: number): [x: number, y: number] => {
    const s = Math.sin(la), t = Math.sinh(Math.atanh(s) - e * Math.atanh(e * s)), xi = Math.atan2(t, Math.cos(lo)), eta = Math.asinh(Math.sin(lo) / Math.hypot(t, Math.cos(lo)));
    return [A * (eta + alpha.reduce((v, k, i) => v + k * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta), 0)), A * (xi + alpha.reduce((v, k, i) => v + k * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta), 0))];
  };
  const [x, y] = tm(lat * rad, (lon + (8 + 7 / 60 + 59.19 / 3600)) * rad);
  return [x, y - tm((39 + 40 / 60 + 5.73 / 3600) * rad, 0)[1]];
}
