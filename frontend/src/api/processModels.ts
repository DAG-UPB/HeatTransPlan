/** The standard process models (backend /api/process-models): the catalogue,
 *  a model's P&ID and running a model on the user's inputs. */

import client from './client';

export interface ProcessModelInput {
  key: string;
  label: string;
  unit: string;
  required: boolean;
  symbol: string;
  default: number | string | null;
  example: number | string | null;
  kind: 'float' | 'choice';
  choices: string[];
  ref: string;
  note: string;
  /** Optional and left empty: the model works it out (e.g. from a substance). */
  derived: boolean;
}

export interface ProcessModelInfo {
  key: string;
  name: string;
  version: string;
  process_type: string;
  category: string;
  manuscript_refs: string;
  /** The processes this model covers (level 3 of the manuscript's Fig. 1). */
  examples?: string[];
  has_pid: boolean;
  inputs: ProcessModelInput[];
}

export interface ProcessModelStream {
  stream: string;
  type: 'hot' | 'cold';
  T_supply_degC: number;
  T_target_degC: number;
  CP_kW_per_K: number;
  Q_kW: number;
}

export interface ProcessModelRun {
  key: string;
  name: string;
  version: string;
  summary: Record<string, string | number | null>[];
  streams: ProcessModelStream[];
  audit: Record<string, string | number | null>[];
  warnings: string[];
}

export async function listProcessModels(): Promise<ProcessModelInfo[]> {
  const { data } = await client.get<ProcessModelInfo[]>('/api/process-models');
  return data;
}

export async function runProcessModel(
  key: string,
  inputs: Record<string, number | string | null>
): Promise<ProcessModelRun> {
  const { data } = await client.post<ProcessModelRun>(
    `/api/process-models/${encodeURIComponent(key)}/run`,
    { inputs }
  );
  return data;
}

/** The P&ID as an object URL for an <img> (fetched with the API key, which
 *  an <img> could not send). Without inputs the stored drawing of the
 *  model's example; with inputs drawn with them and their result. The
 *  caller revokes it. */
export async function processModelPid(
  key: string,
  inputs?: Record<string, number | string | null>
): Promise<string> {
  const url = `/api/process-models/${encodeURIComponent(key)}/pid.svg`;
  const { data } = inputs
    ? await client.post<Blob>(url, { inputs }, { responseType: 'blob' })
    : await client.get<Blob>(url, { responseType: 'blob' });
  return URL.createObjectURL(new Blob([data], { type: 'image/svg+xml' }));
}

/** One part of a P&ID drawn in the app (process_models/pid_kit.py to_shapes);
 *  units are points, y downwards. */
type PidInk = { color: string; opacity: number } | null;
export type PidPart =
  | {
      kind: 'path';
      d: string;
      fill: PidInk;
      stroke: PidInk;
      width: number;
      dash: number[] | null;
      hatch: { d: string; size: number; color: string | null; width: number } | null;
      cap: string;
      join: string;
    }
  | {
      kind: 'text';
      /** x at the anchor given by align, y the baseline. */
      /** key: the input the line shows, if any (editable in the drawing). */
      lines: { text: string; x: number; y: number; w: number; key: string | null }[];
      size: number;
      weight: 'bold' | 'normal';
      color: string | null;
      align: 'start' | 'middle' | 'end';
    };
export interface PidParts {
  width: number;
  height: number;
  parts: PidPart[];
}

/** The P&ID drawn with these inputs, as parts the app draws itself. */
export async function processModelPidParts(
  key: string,
  inputs: Record<string, number | string | null>
): Promise<PidParts> {
  const { data } = await client.post<PidParts>(
    `/api/process-models/${encodeURIComponent(key)}/pid`,
    { inputs }
  );
  return data;
}
