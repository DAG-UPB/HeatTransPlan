/** Pins the whole economic analysis — tables, key results, summaries and every
 *  chart spec — for real optimization output, each reference system, both
 *  themes and both languages. A refactoring that moves a number, a colour or a
 *  word fails here. */

import { describe, it, expect, beforeEach } from 'vitest';
import i18n from '../../i18n';
import type { EconNumbers } from '../../types/economics';
import numbers from '../../test/fixtures/economics_numbers.json';
import { buildEconomics, econReportData } from './econModel';
import type { RefType } from './econConfig';
import { econDefaults } from '../../test/backendFixtures';
import { dump } from '../../test/dump';

// What the backend returns for each case (tests/test_economics.py proves
// those numbers equal the ones the page used to compute itself).
const N = numbers as unknown as Record<string, EconNumbers | null>;
const picks = ['none', 'one', 'several'];
const REFS: RefType[] = ['gas', 'oil', 'eboiler'];
// The backend's default inputs, as the page gets them.
const DEFAULTS = econDefaults().form;

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

describe('economic model', () => {
  for (const ref of REFS) {
    for (const name of picks) {
      it(`buildEconomics ${ref} ${name}`, () => {
        expect(dump(buildEconomics(i18n.t, DEFAULTS, ref, N[`${ref}_${name}`]))).toMatchSnapshot();
      });
    }
  }

  it('dark theme and a fixed sensitivity window', () => {
    expect(dump(buildEconomics(i18n.t, DEFAULTS, 'gas', N.dark_sens, true))).toMatchSnapshot();
  });

  it('changed inputs', () => {
    const form = { ...DEFAULTS, specCost: 1500, funding: 40, co2ElPriced: 1, T: 15 };
    expect(dump(buildEconomics(i18n.t, form, 'oil', N.changed))).toMatchSnapshot();
  });

  it('German report data', async () => {
    await i18n.changeLanguage('de');
    expect(dump(econReportData(i18n.t, DEFAULTS, 'gas', N.gas_several))).toMatchSnapshot();
  });

  it('report data, core and pump choice', () => {
    expect(dump(econReportData(i18n.t, DEFAULTS, 'eboiler', N.eboiler_one))).toMatchSnapshot();
    expect(buildEconomics(i18n.t, DEFAULTS, 'gas', N.none)).toBeNull();
  });

  it('draws any two inputs on the heatmap and the impact bars', () => {
    const e = buildEconomics(i18n.t, DEFAULTS, 'gas', N.axes_impact)!;
    const sens = e.figures.sens;
    expect(sens.layout.title.text).toBe('Sensitivity: net present value by CO₂ price and Heat pump price (machine) (0 % funding)');
    expect(sens.layout.xaxis.title.text).toBe('CO₂ price [€/t]');
    expect(sens.layout.yaxis.title.text).toBe('Heat pump price (machine) [€/kW]');
    expect(sens.data[0].x).toEqual(N.axes_impact!.sensitivity.xVals);
    expect(e.sensExplain).toContain('CO₂ price');
    const fig = e.figures.impact!;
    const bars = N.axes_impact!.impact!.bars;
    expect(fig.data[0].y).toHaveLength(bars.length);
    expect(fig.data[0].y[0]).toBe('Natural gas price incl. CO₂ (+10 %)');
    expect(fig.data[0].x).toEqual(bars.map((b) => b.delta));
    expect(fig.data[0].marker.color).toEqual(bars.map((b) => (b.delta >= 0 ? '#16A34A' : '#DC2626')));
    expect(dump(e.figures)).toMatchSnapshot();
  });

  it('a theoretical pump: its archetype as a dashed line, the real machines as reference', () => {
    // The fixture's default pump is theoretical; its curve here is just the
    // pump itself, with the fixture's real machines as the reference.
    const base = N.gas_none!;
    const n = {
      ...base,
      size: {
        ...base.size,
        theoretical: true,
        sizes: [{ point: base.pump, npv: base.results[0].npv }],
        reference: base.size.sizes,
      },
    } as EconNumbers;
    const out = buildEconomics(i18n.t, DEFAULTS, 'gas', n)!;
    const [curve, reference] = out.figures.size.data as unknown as Array<{
      name: string;
      line: { dash?: string };
      x: number[];
    }>;
    expect(curve.name).toBe(`Theoretical (${n.size.sizes[0].point.refrigerant}): best per size`);
    expect(curve.line.dash).toBe('dash');
    expect(reference.name).toBe('Real heat pumps, best per size');
    expect(reference.x).toEqual(n.size.reference.map((s) => s.point.Q_demand));
    // Both lines can be clicked to analyse a pump.
    expect(out.sizes).toHaveLength(n.size.sizes.length + n.size.reference.length);
  });
});
