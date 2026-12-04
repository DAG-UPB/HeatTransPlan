/** A button for a part's banner ("Ströme 12/18") that opens the stream
 *  selection in a side panel, so the streams can be changed from the heat
 *  pump or the economics part without scrolling back. The panel holds the
 *  same table as part 2; a change reruns the pinch and everything after it. */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ListChecks, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../../store/projectStore';
import { useAnalysisStore } from '../../store/analysisStore';
import StreamSelector from './StreamSelector';

export default function StreamDrawer() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const processes = useProjectStore((s) => s.state.processes);
  const selection = useAnalysisStore((s) => s.selectedStreams);
  let total = 0;
  let on = 0;
  processes.forEach((p, pi) =>
    (p.streams ?? []).forEach((_s, si) => {
      total++;
      if (selection[`stream_${pi}_${si}`] ?? true) on++;
    })
  );

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open]);

  return (
    <>
      <button
        type="button"
        className="pa-drawer-btn"
        title={t('stream_drawer.hint')}
        onClick={(e) => {
          // In the part's banner: open the panel, do not fold the part.
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <ListChecks size={13} /> {t('stream_drawer.button', { on, total })}
      </button>
      {open &&
        createPortal(
          <div className="pa-drawer-shade" onClick={() => setOpen(false)}>
            <aside className="pa-drawer" onClick={(e) => e.stopPropagation()}>
              <div className="pa-drawer-head">
                <strong>{t('stream_drawer.title')}</strong>
                <button
                  type="button"
                  className="pa-drawer-close"
                  onClick={() => setOpen(false)}
                  title={t('stream_drawer.close')}
                >
                  <X size={16} />
                </button>
              </div>
              <p className="pa-drawer-note">{t('stream_drawer.note')}</p>
              <StreamSelector applyOnClose />
            </aside>
          </div>,
          document.body
        )}
    </>
  );
}
