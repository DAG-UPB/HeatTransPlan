/** The economic analysis numbers from the backend, refetched when an input
 *  changes. Requests wait until the inputs have been still for a moment, so
 *  dragging a slider sends one request, not one per step; an answer that
 *  arrives after a newer request was sent is dropped. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { runEconomics } from '../api/analysis';
import type { HPIOptimizationResult, OptimizedIntegrationPoint } from '../types/analysis';
import type { EconNumbers, SensBase, SensVar } from '../types/economics';

const DEBOUNCE_MS = 250;

export interface EconJob {
  selected: OptimizedIntegrationPoint[];
  opt: HPIOptimizationResult | null | undefined;
  /** This job's own inputs (a scenario's); without them the common ones. */
  form?: Record<string, number> | null;
  refType?: string;
}

/** One analysis per job (e.g. per saved scenario), each with its own inputs
 *  or the common ones. */
export function useEconomicsList(
  jobs: EconJob[],
  form: Record<string, number> | null,
  refType: string,
  sensBase: SensBase | null = null,
  sensAxes: [SensVar, SensVar] = ['pFuel', 'pEl'],
  impactStep = 10,
  impactSteps: Partial<Record<SensVar, number>> = {}
) {
  const [numbers, setNumbers] = useState<Array<EconNumbers | null>>([]);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const id = ++latest.current;
    // No inputs yet: the backend's defaults are still on their way.
    if (!form) return;
    const timer = setTimeout(() => {
      Promise.all(
        jobs.map((j) =>
          runEconomics(
            j.form ?? form,
            j.refType ?? refType,
            j.selected,
            j.opt,
            sensBase,
            sensAxes,
            impactStep,
            impactSteps
          )
        )
      )
        .then((all) => {
          if (id !== latest.current) return;
          setNumbers(all);
          setError(null);
        })
        .catch((e: unknown) => {
          if (id === latest.current) setError(e instanceof Error ? e.message : String(e));
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    jobs,
    form,
    refType,
    sensBase,
    sensAxes[0],
    sensAxes[1],
    impactStep,
    JSON.stringify(impactSteps),
  ]);

  return { numbers, error };
}

/** The analysis of the one pump on the page. */
export function useEconomics(
  form: Record<string, number>,
  refType: string,
  selected: OptimizedIntegrationPoint[],
  opt: HPIOptimizationResult | null | undefined,
  sensBase: SensBase | null = null,
  sensAxes: [SensVar, SensVar] = ['pFuel', 'pEl'],
  impactStep = 10,
  impactSteps: Partial<Record<SensVar, number>> = {}
) {
  const jobs = useMemo(() => [{ selected, opt }], [selected, opt]);
  const { numbers, error } = useEconomicsList(
    jobs,
    form,
    refType,
    sensBase,
    sensAxes,
    impactStep,
    impactSteps
  );
  return { numbers: numbers[0] ?? null, error };
}
