/** Whether the possible heat recovery is credited: all or nothing (no share in
 *  between, 2026-12-18). Parts 1 and 2 both follow it. */

import { useTranslation } from 'react-i18next';
import { useAnalysisStore } from '../../store/analysisStore';
import ChartHelpButton from '../ui/ChartHelpButton';

export default function HeatRecoveryToggle() {
  const { t } = useTranslation();
  const pct = useAnalysisStore((s) => s.recoveryPct);
  const setPct = useAnalysisStore((s) => s.setRecoveryPct);
  const busy = useAnalysisStore((s) => s.hpiLoading || s.hpiOptimizationLoading);
  const end = (value: number, label: string, hint: string) => (
    <button
      type="button"
      className={`pa-recovery-end${pct === value ? ' active' : ''}`}
      onClick={() => setPct(value)}
      disabled={busy}
      aria-pressed={pct === value}
      title={hint}
    >
      {label}
    </button>
  );

  return (
    <div className="pa-recovery">
      <span className="pa-recovery-title">
        {t('analysis.recovery.title')}
        <ChartHelpButton
          inline
          title={t('analysis.recovery.title')}
          description={t('optimization.desc_hr_toggle')}
        />
      </span>
      {end(0, t('analysis.recovery.no'), t('analysis.recovery.explanation_no'))}
      {end(100, t('analysis.recovery.with'), t('analysis.recovery.explanation_with'))}
    </div>
  );
}
