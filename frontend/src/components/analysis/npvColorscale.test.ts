import { describe, it, expect } from 'vitest';
// Plotly's own check: a scale it rejects is silently swapped for its default.
// @ts-expect-error plain CommonJS source without types
import scales from 'plotly.js/src/components/colorscale/scales.js';
import { npvColorscale } from './econCharts';

describe('npvColorscale', () => {
  it('is a scale Plotly accepts wherever the break at 0 falls', () => {
    // 0.3125095290266… once rounded the last stop to 0.999…, and the heatmap
    // turned blue to brown instead of red to green; at 0.0055… the last red
    // stop landed above the first green one.
    const breaks = [
      0,
      1,
      0.5,
      0.31250952902660445,
      0.005502751375687844,
      ...Array.from({ length: 20000 }, () => Math.random()),
    ];
    for (const p0 of breaks) {
      const s = npvColorscale(p0);
      expect(s[0][0]).toBe(0);
      expect(s[s.length - 1][0]).toBe(1);
      expect(scales.isValid(s), `p0 = ${p0}`).toBe(true);
    }
  });
});
