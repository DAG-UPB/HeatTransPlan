/** The page reads streams exactly as the backend does: both are held to the
 *  same reference files (backend/tests/test_project_analysis.py and
 *  test_backend_logic.py check the backend side). */

import { describe, expect, it } from 'vitest';
import type { ProcessNode } from '../types/process';
import type { Stream } from '../types/stream';
import { backendExample, backendFixture } from '../test/backendFixtures';
import { extractStreamInfo } from './streamInfo';
import { getStreamInfo, selectedStreams, suggestIntegration } from './streamUtils';

type InfoCase = { stream: Stream; info: Record<string, number | string | null> };
type SelectionCase = {
  example: string;
  selection: Record<string, boolean>;
  streams: ReturnType<typeof selectedStreams>;
};

const close = (got: unknown, want: unknown) =>
  typeof want === 'number' && typeof got === 'number'
    ? Math.abs(got - want) <= 1e-12 * Math.max(1, Math.abs(want))
    : got === want;

describe('stream values', () => {
  const cases = backendFixture<InfoCase[]>('stream_info_reference.json');

  it.each(cases.map((c) => [c.stream.name ?? '?', c] as const))('%s', (_, c) => {
    const got = getStreamInfo(c.stream) as unknown as Record<string, unknown>;
    for (const [k, want] of Object.entries(c.info)) expect(close(got[k], want), k).toBe(true);
    // The map, the table and the CSV read the same numbers.
    const shown = extractStreamInfo(
      c.stream as unknown as Record<string, unknown>
    ) as unknown as Record<string, unknown>;
    for (const k of ['tin', 'tout', 'mdot', 'cp', 'CP', 'Q'])
      expect(close(shown[k], c.info[k]), k).toBe(true);
    expect(shown.type).toBe(
      c.info.type === null ? null : String(c.info.type).startsWith('Hot') ? 'hot' : 'cold'
    );
  });
});

describe('selected streams', () => {
  const cases = backendFixture<SelectionCase[]>('selected_streams_reference.json');

  it.each(cases.map((c, i) => [`${c.example} #${i}`, c] as const))('%s', (_, c) => {
    const project = backendExample<{ processes: ProcessNode[] }>(c.example);
    expect(selectedStreams(project.processes, c.selection)).toEqual(c.streams);
  });
});

describe('suggested heat pump connection', () => {
  // Example 1 with its streams typed as the case needs; one hot and one cold
  // stream picked, or all of them.
  const project = backendExample<{ processes: ProcessNode[] }>('heat_integration_example_1.json');
  const keys: { key: string; hot: boolean; stream: Stream }[] = [];
  project.processes.forEach((p, i) =>
    (p.streams ?? []).forEach((stream, j) => {
      const info = getStreamInfo(stream);
      if (info.tin === null || info.tout === null || info.CP === null) return;
      keys.push({ key: `stream_${i}_${j}`, hot: info.tin > info.tout, stream });
    })
  );
  const hot = keys.find((k) => k.hot)!;
  const cold = keys.find((k) => !k.hot)!;
  const pick = (picked: typeof keys, hotType: Stream['type'], coldType: Stream['type']) => {
    for (const k of keys) k.stream.type = k.hot ? hotType : coldType;
    return suggestIntegration(
      project.processes,
      Object.fromEntries(picked.map((k) => [k.key, true]))
    );
  };

  it('is direct for one water stream on each side', () => {
    expect(pick([hot, cold], 'water', 'water')).toEqual({ integration: 'direct', reasons: [] });
  });
  it('is direct for one thermal oil stream on a side, like water', () => {
    expect(pick([hot, cold], 'thermal_oil', 'thermal_oil')).toEqual({
      integration: 'direct',
      reasons: [],
    });
    expect(pick([hot, cold], 'thermal_oil', 'air').integration).toBe('indirect_sink');
  });
  it('is direct for steam on the source too', () => {
    expect(pick([hot, cold], 'steam', 'water')).toEqual({ integration: 'direct', reasons: [] });
  });
  it('stays direct for steam on the sink (the condenser raises the steam), but says so', () => {
    expect(pick([hot, cold], 'water', 'steam')).toEqual({
      integration: 'direct',
      reasons: ['sink_steam'],
    });
  });
  it('puts a water circuit on a side whose stream is neither water nor steam', () => {
    expect(pick([hot, cold], 'product', 'water')).toEqual({
      integration: 'indirect_source',
      reasons: ['source_medium'],
    });
    expect(pick([hot, cold], 'water', 'air')).toEqual({
      integration: 'indirect_sink',
      reasons: ['sink_medium'],
    });
    expect(pick([hot, cold], 'air', 'steam').integration).toBe('indirect_source');
    expect(pick([hot, cold], 'air', 'product').integration).toBe('indirect_both');
  });
  it('puts one on each side with more than one stream there', () => {
    const hots = keys.filter((k) => k.hot);
    const colds = keys.filter((k) => !k.hot);
    expect(hots.length).toBeGreaterThan(1);
    expect(colds.length).toBeGreaterThan(1);
    expect(pick([...hots, cold], 'water', 'water')).toEqual({
      integration: 'indirect_source',
      reasons: ['source_many'],
    });
    expect(pick([hot, ...colds], 'water', 'water')).toEqual({
      integration: 'indirect_sink',
      reasons: ['sink_many'],
    });
    expect(pick(keys, 'water', 'water')).toEqual({
      integration: 'indirect_both',
      reasons: ['source_many', 'sink_many'],
    });
  });
});
