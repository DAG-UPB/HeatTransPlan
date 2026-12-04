/** The input form lists exactly the inputs the backend has defaults for. */

import { describe, expect, it } from 'vitest';
import { econDefaults } from '../../test/backendFixtures';
import { FIELDS, FORM_KEYS, REF_TYPES } from './econConfig';

it('has a field for every default the backend serves, and no other', () => {
  const d = econDefaults();
  expect([...FORM_KEYS].sort()).toEqual(Object.keys(d.form).sort());
  expect(FIELDS.map((f) => f[0]).sort()).toEqual([...FORM_KEYS].sort());
  expect(Object.keys(d.presets).sort()).toEqual([...REF_TYPES].sort());
});

describe('impact steps at once', () => {
  it("scales points and years with the common step, the backend's own at 10 %", async () => {
    const { stepsAt } = await import('./econConfig');
    expect(stepsAt(10)).toEqual({ i: 1, rFuel: 1, rEl: 1, rCo2: 1, funding: 10, T: 5 });
    expect(stepsAt(15)).toEqual({ i: 1.5, rFuel: 1.5, rEl: 1.5, rCo2: 1.5, funding: 15, T: 8 });
    expect(stepsAt(1).T).toBe(1);
  });
});
