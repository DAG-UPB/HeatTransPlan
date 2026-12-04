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
 *  an <img> could not send). The caller revokes it. */
export async function processModelPid(key: string): Promise<string> {
  const { data } = await client.get<Blob>(
    `/api/process-models/${encodeURIComponent(key)}/pid.svg`,
    {
      responseType: 'blob',
    }
  );
  return URL.createObjectURL(new Blob([data], { type: 'image/svg+xml' }));
}
