/** The scenarios, in the bar of each analysis part: the one in use as a
 *  button; a click opens the list to switch, rename or delete one, and to
 *  save the current state as a new one (default name "Szenario N"). */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Layers, Pencil, X } from 'lucide-react';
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
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const active = scenarios.find((s) => s.id === activeId);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest('.pa-scenario-pop') && !el.closest('.pa-scenario-menu')) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const save = () => {
    saveScenario(name.trim() || t('ui.scenario_default', { n: scenarios.length + 1 }));
    setName('');
  };
  const rename = (idx: number, v: string) => {
    if (v.trim()) renameScenario(idx, v.trim());
    setEditing(null);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="pa-drawer-btn pa-scenario-menu"
        title={t('scenario_menu.hint')}
        onClick={(e) => {
          // In a part's banner: open the list, do not fold the part.
          e.preventDefault();
          e.stopPropagation();
          const r = btn.current?.getBoundingClientRect();
          if (r) setPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
          setOpen(!open);
        }}
      >
        <Layers size={13} /> {active?.name ?? t('scenario_menu.none')}
      </button>
      {open &&
        pos &&
        createPortal(
          <div className="pa-scenario-pop" style={{ top: pos.top, right: pos.right }}>
            <div className="pa-scenario-pop-title">{t('scenario_menu.title')}</div>
            {scenarios.length === 0 && (
              <div className="pa-scenario-pop-empty">{t('scenario_menu.empty')}</div>
            )}
            {scenarios.map((sc, idx) => (
              <div key={sc.id} className={`pa-scenario-row${sc.id === activeId ? ' active' : ''}`}>
                {editing === idx ? (
                  <input
                    autoFocus
                    defaultValue={sc.name}
                    onBlur={(e) => rename(idx, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') rename(idx, e.currentTarget.value);
                      if (e.key === 'Escape') setEditing(null);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="pa-scenario-name"
                    onClick={() => loadScenario(idx)}
                    title={t('scenario_menu.load')}
                  >
                    {sc.name}
                  </button>
                )}
                <button
                  type="button"
                  className="pa-scenario-icon"
                  onClick={() => setEditing(idx)}
                  title={t('scenario_menu.rename')}
                  aria-label={t('scenario_menu.rename')}
                >
                  <Pencil size={12} />
                </button>
                <button
                  type="button"
                  className="pa-scenario-icon"
                  onClick={() => deleteScenario(idx)}
                  title={t('scenario_menu.delete')}
                  aria-label={`${t('scenario_menu.delete')}: ${sc.name}`}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            <div className="pa-scenario-new">
              <input
                value={name}
                placeholder={t('ui.scenario_default', { n: scenarios.length + 1 })}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && save()}
              />
              <button type="button" className="pa-apply" onClick={save}>
                {t('scenario_menu.save')}
              </button>
            </div>
            <div className="pa-scenario-pop-hint">{t('scenario_menu.save_hint')}</div>
          </div>,
          document.body
        )}
    </>
  );
}
