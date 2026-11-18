/** How the heat pump is connected: the case the selected streams suggest
 *  (suggestIntegration) unless the user picked one. */

import { useMemo } from 'react';
import { useAnalysisStore } from '../store/analysisStore';
import { useProjectStore } from '../store/projectStore';
import type { Integration } from '../types/analysis';
import { suggestIntegration } from '../utils/streamUtils';

export function useIntegration() {
  const processes = useProjectStore((s) => s.state.processes);
  const selection = useAnalysisStore((s) => s.selectedStreams);
  const chosen = useAnalysisStore((s) => s.integration);
  const setIntegration = useAnalysisStore((s) => s.setIntegration);
  const suggestion = useMemo(
    () => suggestIntegration(processes, selection),
    [processes, selection]
  );
  return {
    /** The case in use. */
    integration: (chosen ?? suggestion.integration) as Integration,
    suggestion,
    /** True while the case follows the streams. */
    auto: chosen === null,
    choose: (c: Integration) => setIntegration(c),
    followStreams: () => setIntegration(null),
  };
}
