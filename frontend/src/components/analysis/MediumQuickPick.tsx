/** Quick pick by medium, one row for the source side (hot streams, the waste
 *  heat) and one for the sink side (cold streams, the demand): "Alle" or one
 *  medium. A click ticks that side's streams of the medium and unticks the
 *  others on that side; the other side stays as it is. One click, one rerun. */

import { useTranslation } from 'react-i18next';
import { useProjectStore } from '../../store/projectStore';
import { useAnalysisStore } from '../../store/analysisStore';
import { getStreamInfo } from '../../utils/streamUtils';

type Side = 'hot' | 'cold';

export default function MediumQuickPick() {
  const { t } = useTranslation();
  const processes = useProjectStore((s) => s.state.processes);
  const selection = useAnalysisStore((s) => s.selectedStreams);
  const setSelectedStreams = useAnalysisStore((s) => s.setSelectedStreams);

  // The streams with a direction (both temperatures known), by side.
  const streams: { key: string; side: Side; medium: string }[] = [];
  processes.forEach((p, pi) =>
    (p.streams ?? []).forEach((s, si) => {
      const info = getStreamInfo(s);
      if (info.tin === null || info.tout === null) return;
      streams.push({
        key: `stream_${pi}_${si}`,
        side: info.tin > info.tout ? 'hot' : 'cold',
        medium: s.type ?? 'water',
      });
    })
  );
  const on = (k: string) => selection[k] ?? true;

  const pick = (side: Side, medium: string | null) => {
    const next = { ...selection };
    for (const s of streams)
      if (s.side === side) next[s.key] = medium === null || s.medium === medium;
    setSelectedStreams(next);
  };

  const row = (side: Side) => {
    const mine = streams.filter((s) => s.side === side);
    if (!mine.length) return null;
    const media = [...new Set(mine.map((s) => s.medium))];
    const allOn = mine.every((s) => on(s.key));
    // A medium is "the pick" when exactly its streams are on.
    const isPick = (m: string) => !allOn && mine.every((s) => on(s.key) === (s.medium === m));
    return (
      <span className="pa-quick">
        <span className={`pa-quick-label ${side}`}>{t(`analysis.quick.${side}`)}</span>
        <button type="button" className={allOn ? 'active' : ''} onClick={() => pick(side, null)}>
          {t('analysis.quick.all')}
        </button>
        {media.map((m) => (
          <button
            key={m}
            type="button"
            className={isPick(m) ? 'active' : ''}
            onClick={() => pick(side, m)}
            title={t('analysis.quick.hint', { medium: t(`stream.types.${m}`) })}
          >
            {t(`stream.types.${m}`)}
            <small>{mine.filter((s) => s.medium === m).length}</small>
          </button>
        ))}
      </span>
    );
  };

  return (
    <div className="pa-quick-row">
      {/* What the buttons pick by: the streams' medium. */}
      <span className="pa-quick-title">{t('analysis.quick.title')}</span>
      {row('hot')}
      {row('cold')}
    </div>
  );
}
