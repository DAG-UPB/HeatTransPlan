/** API client for analysis endpoints. */

import client from './client';
import { jsonBody } from './compress';
import type {
  CopFormulaValidateResult,
  CopPointRequest,
  CopPointResult,
  HPIOptimizationRequest,
  HPIOptimizationResult,
  HPIRequest,
  HPIResult,
  PinchRequest,
  PinchResult,
  StatusQuoRequest,
  StatusQuoResult,
  OptimizedIntegrationPoint,
} from '../types/analysis';
import type { EconNumbers, SensBase, SensVar } from '../types/economics';
import type { EconDefaults } from '../components/analysis/econConfig';
import { useAnalysisStore } from '../store/analysisStore';

export async function runPinch(req: PinchRequest): Promise<PinchResult> {
  const { data } = await client.post<PinchResult>('/api/analysis/pinch', req);
  return data;
}

export async function runHPI(req: HPIRequest): Promise<HPIResult> {
  const { data } = await client.post<HPIResult>('/api/analysis/hpi', req);
  return data;
}

/** The last few answers by their exact request, in the browser only: the
 *  same request again (back on the page after visiting another, the same
 *  streams re-applied) gives the same answer without the round trip. A failed
 *  request is not kept. Nothing is stored on the server. */
function recent<T>(size: number) {
  const cache = new Map<string, Promise<T>>();
  return (key: string, run: () => Promise<T>): Promise<T> => {
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit); // most recent last
      return hit;
    }
    const p = run();
    cache.set(key, p);
    p.catch(() => cache.get(key) === p && cache.delete(key));
    while (cache.size > size) cache.delete(cache.keys().next().value as string);
    return p;
  };
}
const recentOptimizations = recent<HPIOptimizationResult>(6);
const recentEconomics = recent<EconNumbers | null>(12);

export async function runHPIOptimization(
  req: HPIOptimizationRequest
): Promise<HPIOptimizationResult> {
  return recentOptimizations(JSON.stringify(req), async () => {
    const { data } = await client.post<HPIOptimizationResult>(
      '/api/analysis/hpi-optimization',
      req
    );
    return data;
  });
}

/** Check a COP formula and preview its value. Called as the user types, so it
 *  deliberately does not touch the optimisation. */
export async function validateCopFormula(
  expression: string,
  T_source = 60,
  T_sink = 110
): Promise<CopFormulaValidateResult> {
  const { data } = await client.post<CopFormulaValidateResult>(
    '/api/analysis/cop-formula/validate',
    { expression, T_source, T_sink }
  );
  return data;
}

/** Every heat pump the trained models know (the COP model page). */
/** One heat pump at four chosen temperatures, rated by both trained models
 *  and the Carnot reference (the heat pump view). */
export async function rateCopPoint(req: CopPointRequest): Promise<CopPointResult> {
  const { data } = await client.post<CopPointResult>('/api/analysis/cop-point', req);
  return data;
}

/** The economic analysis of the pump picked (or the default one). Every
 *  feasible pump is sent, real machines and archetypes: the size curve runs
 *  over all of them. */
export async function runEconomics(
  form: Record<string, number>,
  refType: string,
  selected: OptimizedIntegrationPoint[],
  opt: HPIOptimizationResult | null | undefined,
  sensBase: SensBase | null = null,
  sensAxes: [SensVar, SensVar] = ['pFuel', 'pEl'],
  impactStep = 10,
  impactSteps: Partial<Record<SensVar, number>> = {}
): Promise<EconNumbers | null> {
  // Each heat pump with only the fields the analysis reads: the COP's text
  // and the inlet temperatures are a third of the request and come back into
  // the answer from the page's own points below.
  const optimization = opt && {
    feasible_points: opt.feasible_points.map(leanPoint),
    max_q_point: opt.max_q_point,
  };
  const request = {
    form,
    ref_type: refType,
    selected_points: selected,
    optimization,
    sens_base: sensBase,
    sens_x: sensAxes[0],
    sens_y: sensAxes[1],
    impact_step: impactStep,
    impact_steps: impactSteps,
  };
  return recentEconomics(JSON.stringify(request), async () => {
    const body = await jsonBody(request);
    const { data } = await client.post<EconNumbers | null>('/api/analysis/economics', body.data, {
      headers: body.headers,
    });
    return data && opt ? withFullPoints(data, opt.feasible_points) : data;
  });
}

/** The fields of a heat pump the economic analysis reads (backend
 *  app/services/economics); the rest stays on the page. */
const ECON_FIELDS = [
  'T_source',
  'T_sink',
  'Q_source',
  'Q_demand',
  'COP',
  'refrigerant',
  'medium_sink',
  'refrigerant_type',
  'hp_level',
  'Q_demand_total',
  'source_limited',
  'demand_limited',
  'theoretical',
] as const;

export function leanPoint(p: OptimizedIntegrationPoint): OptimizedIntegrationPoint {
  const out: Record<string, unknown> = {};
  for (const k of ECON_FIELDS) if (p[k] !== undefined) out[k] = p[k];
  return out as unknown as OptimizedIntegrationPoint;
}

const pointId = (p: OptimizedIntegrationPoint) =>
  [p.refrigerant, p.medium_sink, p.T_sink, p.T_source, p.Q_demand, p.Q_source, p.COP].join('|');

/** The size curve's pumps as the page has them (all fields), so a click on
 *  the curve selects the same object the optimization chart would. */
export function withFullPoints(
  data: EconNumbers,
  points: OptimizedIntegrationPoint[]
): EconNumbers {
  if (!data.size) return data;
  const byId = new Map(points.map((p) => [pointId(p), p]));
  const full = (p: OptimizedIntegrationPoint) => byId.get(pointId(p)) ?? p;
  return {
    ...data,
    size: {
      ...data.size,
      sizes: data.size.sizes.map((s) => ({ ...s, point: full(s.point) })),
      optimum: data.size.optimum && { ...data.size.optimum, point: full(data.size.optimum.point) },
    },
  };
}

export async function runStatusQuo(req: StatusQuoRequest): Promise<StatusQuoResult> {
  const { data } = await client.post<StatusQuoResult>('/api/analysis/status-quo', req);
  return data;
}

export async function generateReport(payload: Record<string, unknown>): Promise<Blob> {
  const { data } = await client.post('/api/analysis/report', payload, {
    responseType: 'blob',
  });
  return data as Blob;
}

export async function getMapPreview(
  payload: Record<string, unknown>
): Promise<{ map_b64: string }> {
  const { data } = await client.post<{ map_b64: string }>('/api/analysis/map-preview', payload);
  return data;
}

let econDefaultsPending: Promise<EconDefaults> | null = null;

/** The economic analysis' default inputs and reference heater presets, from
 *  the backend (the one place they are kept). Asked once; kept in the
 *  analysis store, where the inputs start from them. A failed request is
 *  asked again next time. */
export function loadEconDefaults(): Promise<EconDefaults> {
  const known = useAnalysisStore.getState().econDefaults;
  if (known) return Promise.resolve(known);
  econDefaultsPending ??= client
    .get<EconDefaults>('/api/analysis/economics/defaults')
    .then(({ data }) => {
      useAnalysisStore.getState().setEconDefaults(data);
      return data;
    })
    .finally(() => {
      econDefaultsPending = null;
    });
  return econDefaultsPending;
}
