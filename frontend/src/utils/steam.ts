/**
 * Saturated steam for a steam stream entered by its pressure: the saturation
 * temperature (IAPWS-IF97, region 4 backward equation) and the heat of
 * vaporisation (steam table, linear between 10 K steps). The same as the
 * backend's app/services/steam.py (both held to
 * tests/fixtures/stream_info_reference.json).
 */

const N = [
  0.11670521452767e4, -0.72421316703206e6, -0.17073846940092e2, 0.1202082470247e5,
  -0.32325550322333e7, 0.1491510861353e2, -0.48232657361591e4, 0.40511340542057e6,
  -0.23855557567849, 0.65017534844798e3,
];

/** Saturation temperature, °C, at an absolute pressure in bar (0.00611 to 220.64 bar). */
export function saturationTemperature(pAbsBar: number): number | null {
  if (!(pAbsBar >= 0.00611657 && pAbsBar <= 220.64)) return null;
  const beta = Math.pow(pAbsBar / 10, 0.25); // MPa
  const E = beta * beta + N[2] * beta + N[5];
  const F = N[0] * beta * beta + N[3] * beta + N[6];
  const G = N[1] * beta * beta + N[4] * beta + N[7];
  const D = (2 * G) / (-F - Math.sqrt(F * F - 4 * E * G));
  const T = (N[9] + D - Math.sqrt((N[9] + D) ** 2 - 4 * (N[8] + N[9] * D))) / 2;
  return T - 273.15;
}

/** Saturation pressure, bar absolute, at a temperature in °C (IAPWS-IF97,
 *  region 4); for the steam table shown on the page. */
export function saturationPressure(tC: number): number | null {
  const T = tC + 273.15;
  if (!(T >= 273.15 && T <= 647.096)) return null;
  const th = T + N[8] / (T - N[9]);
  const A = th * th + N[0] * th + N[1];
  const B = N[2] * th * th + N[3] * th + N[4];
  const C = N[5] * th * th + N[6] * th + N[7];
  return ((2 * C) / (-B + Math.sqrt(B * B - 4 * A * C))) ** 4 * 10; // MPa → bar
}

// Heat of vaporisation, kJ/kg, at 0, 10, …, 300 °C (saturated steam table).
export const HFG = [
  2500.9, 2477.2, 2453.5, 2429.8, 2406.0, 2381.9, 2357.7, 2333.0, 2308.0, 2282.5, 2256.4, 2229.6,
  2202.1, 2173.7, 2144.3, 2113.8, 2082.0, 2048.8, 2014.2, 1977.9, 1939.7, 1899.7, 1857.4, 1812.8,
  1765.4, 1715.3, 1661.8, 1604.6, 1543.0, 1476.2, 1404.2,
];

/** Heat of vaporisation, kJ/kg, at a saturation temperature in °C (0 to 300 °C). */
export function vaporisationEnthalpy(tSat: number): number | null {
  if (!(tSat >= 0 && tSat <= 300)) return null;
  const i = Math.min(Math.floor(tSat / 10), HFG.length - 2);
  const f = tSat / 10 - i;
  return HFG[i] + f * (HFG[i + 1] - HFG[i]);
}

/** Absolute pressure in bar from a value and its unit. "bar ü" (gauge) is
 *  the default; plain "bar" is absolute. */
export function absolutePressure(val: number | null, unit: string | undefined): number | null {
  if (val === null) return null;
  if (unit === 'bar a' || unit === 'bar') return val;
  if (unit === 'Pa') return val / 1e5;
  if (unit === 'atm') return val * 1.01325;
  return val + 1.01325; // bar ü
}

/** cp of water and condensate, kJ/(kg·K), when the stream gives none. */
export const CP_WATER = 4.19;
/** The temperature span a phase change is spread over, K: the analysis needs
 *  a span, and a condensing or boiling stream barely has one. */
export const PHASE_SPAN = 1;

export interface Segment {
  tin: number;
  tout: number;
  CP: number;
  part: 'condensing' | 'condensate' | 'feed_water' | 'evaporating';
}

/** A steam stream's parts, from its pressure, mass flow (kg/s), cp of the
 *  water side and one water temperature. With an outlet (the condensate) it
 *  is waste heat: it condenses at T_s, then the condensate cools to the
 *  outlet. With an inlet (the feed water) it is a demand: the water is heated
 *  to T_s, then evaporates. Null without the data to tell. */
export function steamSegments(
  pAbs: number,
  mdot: number,
  cp: number | null,
  tin: number | null,
  tout: number | null
): { tSat: number; hFg: number; segments: Segment[] } | null {
  const tSat = saturationTemperature(pAbs);
  const hFg = tSat === null ? null : vaporisationEnthalpy(tSat);
  if (tSat === null || hFg === null) return null;
  const cpw = cp ?? CP_WATER;
  const latent = (mdot * hFg) / PHASE_SPAN;
  const hot = tout !== null && (tin === null || tin > tout);
  const segments: Segment[] = [];
  if (hot) {
    segments.push({ tin: tSat, tout: tSat - PHASE_SPAN, CP: latent, part: 'condensing' });
    if (tout! < tSat - PHASE_SPAN)
      segments.push({ tin: tSat - PHASE_SPAN, tout: tout!, CP: mdot * cpw, part: 'condensate' });
  } else if (tin !== null) {
    if (tin < tSat) segments.push({ tin, tout: tSat, CP: mdot * cpw, part: 'feed_water' });
    segments.push({ tin: tSat, tout: tSat + PHASE_SPAN, CP: latent, part: 'evaporating' });
  } else return null;
  return { tSat, hFg, segments };
}
