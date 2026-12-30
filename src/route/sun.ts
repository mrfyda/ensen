// SUN — where it stands, after the Astronomical Almanac's low-precision formulae: right to a
// hundredth of a degree or so.

const RAD = Math.PI / 180;

/** Where the sun stands, in degrees: its height above the horizon, with the air's bending of light, and its bearing from north by east. */
export function sunAt(moment: Date, lat: number, lon: number): { height: number; bearing: number } {
  const days = moment.getTime() / 86_400_000 - 10_957.5, wrap = (d: number) => ((d % 360) + 360) % 360;       // since noon of 1 January 2000
  const mean = wrap(280.46 + 0.9856474 * days), g = wrap(357.528 + 0.9856003 * days) * RAD;
  const along = (mean + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, tilt = (23.439 - 0.0000004 * days) * RAD;
  const right = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along)), up = Math.asin(Math.sin(tilt) * Math.sin(along));
  const hour = (wrap((18.697374558 + 24.06570982441908 * days) * 15 + lon) * RAD) - right, phi = lat * RAD;
  const true_ = Math.asin(Math.sin(phi) * Math.sin(up) + Math.cos(phi) * Math.cos(up) * Math.cos(hour)) / RAD;
  const bearing = wrap(Math.atan2(-Math.sin(hour), Math.tan(up) * Math.cos(phi) - Math.sin(phi) * Math.cos(hour)) / RAD);
  return { height: true_ + (true_ > -1 ? 0.0167 / Math.tan((true_ + 10.3 / (true_ + 5.11)) * RAD) : 0), bearing };
}
