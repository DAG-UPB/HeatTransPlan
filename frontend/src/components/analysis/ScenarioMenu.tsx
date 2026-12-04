/** The scenarios in the page header: one pill each (the one in use filled).
 *  A click loads one, a double click renames it, × deletes it, and + saves
 *  the current state as a new one ("Szenario N", rename it by double click). */

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAnalysisStore } from '../../store/analysisStore';

export default function ScenarioMenu() {
  const { t } = useTranslation();
  const scenarios = useAnalysisStore((s) => s.scenarios);
  const activeId = useAnalysisStore((s) => s.activeScenarioId);
  const loadScenario = useAnalysisStore((s) => s.loadScenario);
  const deleteScenario = useAnalysisStore((s) => s.deleteScenario);
  const renameScenario = useAnalysisStore((s) => s.renameScenario);
  const saveScenario = useAnalysisStore((s) => s.saveScenario);
  const [editing, setEditing] = useState<number | null>(null);

  const rename = (idx: number, v: string) => {
    if (v.trim()) renameScenario(idx, v.trim());
    setEditing(null);
  };

  return (
    <div className="pa-scenario-menu" role="group" aria-label={t('scenario_menu.title')}>
      {scenarios.map((sc, idx) => {
        const active = sc.id === activeId;
        return editing === idx ? (
          <input
            key={sc.id}
            className="pa-spill-edit"
            autoFocus
            defaultValue={sc.name}
            aria-label={t('scenario_menu.rename')}
            onBlur={(e) => rename(idx, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') rename(idx, e.currentTarget.value);
              if (e.key === 'Escape') setEditing(null);
            }}
          />
        ) : (
          <span key={sc.id} className={`pa-spill${active ? ' active' : ''}`}>
            <button
              type="button"
              className="pa-spill-name"
              onClick={() => loadScenario(idx)}
              onDoubleClick={() => setEditing(idx)}
              title={t('ui.scenario_hint')}
              aria-pressed={active}
            >
              {sc.name}
            </button>
            <button
              type="button"
              className="pa-spill-x"
              onClick={() => deleteScenario(idx)}
              title={t('scenario_menu.delete')}
              aria-label={`${t('scenario_menu.delete')}: ${sc.name}`}
            >
              <X size={11} />
            </button>
          </span>
        );
      })}
      <button
        type="button"
        className="pa-spill-add"
        onClick={() => saveScenario(t('ui.scenario_default', { n: scenarios.length + 1 }))}
        title={t('scenario_menu.add')}
        aria-label={t('scenario_menu.add')}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}
