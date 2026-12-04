/** Streams from a process model: the dialog starts on the model's example,
 *  calculates, and adds the picked streams with CP and their source; a
 *  refused input shows the model's reason. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '../../i18n';
import ProcessModelDialog from './ProcessModelDialog';
import { streamSchema } from '../../schemas/projectSchema';
import type { Stream } from '../../types/stream';

const MODEL = {
  key: 'continuous_heating_of_fluid',
  name: 'Continuous heating of fluid',
  version: '1.0',
  process_type: 'Thermal activation of fluid products',
  category: 'Continuous heating of fluid',
  manuscript_refs: 'Eq. (18), (19)',
  has_pid: true,
  inputs: [
    {
      key: 'mass_flow_kg_h',
      label: 'Product mass flow rate',
      unit: 'kg/h',
      required: true,
      symbol: 'm',
      default: null,
      example: 3135,
      kind: 'float',
      choices: [],
      ref: '',
      note: '',
      derived: false,
    },
    {
      key: 'T_in',
      label: 'Product inlet temperature',
      unit: 'degC',
      required: true,
      symbol: '',
      default: null,
      example: 4,
      kind: 'float',
      choices: [],
      ref: '',
      note: '',
      derived: false,
    },
    {
      key: 'cp',
      label: 'Specific heat capacity',
      unit: 'kJ/(kg K)',
      required: false,
      symbol: '',
      default: null,
      example: 3.89,
      kind: 'float',
      choices: [],
      ref: '',
      note: '',
      derived: true,
    },
    {
      key: 'T_amb',
      label: 'Ambient temperature',
      unit: 'degC',
      required: false,
      symbol: '',
      default: 20,
      example: 20,
      kind: 'float',
      choices: [],
      ref: '',
      note: '',
      derived: false,
    },
  ],
};
const RUN = {
  key: MODEL.key,
  name: MODEL.name,
  version: '1.0',
  summary: [
    { Quantity: 'HEATING DEMAND', Value: 291.6, Unit: 'kW', 'Manuscript ref.': 'Eq. (18)' },
  ],
  streams: [
    {
      stream: 'product heating',
      type: 'cold',
      T_supply_degC: 4,
      T_target_degC: 90,
      CP_kW_per_K: 3.3875,
      Q_kW: 291.325,
    },
    {
      stream: 'product cooling',
      type: 'hot',
      T_supply_degC: 90,
      T_target_degC: 4,
      CP_kW_per_K: 3.3875,
      Q_kW: 291.325,
    },
  ],
  audit: [],
  warnings: [],
};

const api = vi.hoisted(() => ({
  listProcessModels: vi.fn(),
  runProcessModel: vi.fn(),
  processModelPid: vi.fn(),
}));
vi.mock('../../api/processModels', () => api);

beforeEach(() => {
  cleanup();
  api.listProcessModels.mockResolvedValue([MODEL]);
  api.runProcessModel.mockResolvedValue(RUN);
  api.processModelPid.mockResolvedValue('blob:pid');
});

describe('process model dialog', () => {
  it('starts on the example, calculates and adds the streams with their source', async () => {
    const onAdd = vi.fn();
    const view = render(<ProcessModelDialog onClose={() => {}} onAdd={onAdd} />);
    await waitFor(() => expect(view.getByDisplayValue('3135')).toBeTruthy(), { timeout: 5000 });
    // An optional input the model derives (cp) starts empty; one with a default too.
    expect(api.processModelPid).toHaveBeenCalledWith(MODEL.key);
    fireEvent.click(view.getByText('Calculate'));
    await waitFor(() => expect(view.getByText('product cooling')).toBeTruthy(), { timeout: 5000 });
    expect(api.runProcessModel).toHaveBeenCalledWith(MODEL.key, {
      mass_flow_kg_h: 3135,
      T_in: 4,
      cp: null,
      T_amb: null,
    });
    fireEvent.click(view.getByText('Add 2 streams'));
    const added = onAdd.mock.calls[0][0] as Stream[];
    expect(added).toHaveLength(2);
    expect(added[0].stream_values).toEqual({ Tin: '4', Tout: '90', CP: '3.3875' });
    expect(added[1].source_model).toEqual({
      key: MODEL.key,
      name: MODEL.name,
      version: '1.0',
      stream: 'product cooling',
      inputs: { mass_flow_kg_h: '3135', T_in: '4' },
    });
    // The source survives saving and loading a project (the stream schema
    // would drop an unknown field).
    const parsed = streamSchema.parse(added[1]) as Stream;
    expect(parsed.source_model?.stream).toBe('product cooling');
  });

  it('shows the reason when the model refuses', async () => {
    api.runProcessModel.mockRejectedValue({
      response: { data: { detail: 'T_in must be below T_process' } },
    });
    const view = render(<ProcessModelDialog onClose={() => {}} onAdd={() => {}} />);
    await waitFor(() => expect(view.getByDisplayValue('3135')).toBeTruthy(), { timeout: 5000 });
    fireEvent.click(view.getByText('Calculate'));
    await waitFor(() => expect(view.getByText('T_in must be below T_process')).toBeTruthy(), {
      timeout: 5000,
    });
  });
});
