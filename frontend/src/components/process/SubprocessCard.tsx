import { Check, Factory, MapPin, Plus, Trash2, X } from 'lucide-react';
import ProcessModelDialog from './ProcessModelDialog';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProcessNode } from '../../types/process';
import type { Stream } from '../../types/stream';
import StreamEditor from './StreamEditor';
import { useUIStore } from '../../store/uiStore';
import { useAnalysisStore } from '../../store/analysisStore';
import { removeStreamFromSelection } from '../../utils/processIndex';
import './SubprocessCard.css';

interface Props {
  id?: string;
  subprocess: ProcessNode;
  subIdx: number;
  groupIdx: number;
  allProcessNames: string[];
  onUpdate: (updated: ProcessNode) => void;
  onDelete: () => void;
  onPlaceRequest: (target: string) => void;
  placementTarget: string | null;
}

const DEFAULT_STREAM: Stream = {
  name: 'Stream 1',
  type: 'product',
  display_vars: ['Tin', 'Tout', 'ṁ', 'cp'],
  stream_values: {},
};

export default function SubprocessCard({
  id,
  subprocess,
  subIdx,
  allProcessNames,
  onUpdate,
  onDelete,
  onPlaceRequest,
  placementTarget,
}: Props) {
  const { t } = useTranslation();
  const expanded = useUIStore((s) => s.expandedSubprocesses.has(subIdx));
  const setExpanded = (v: boolean) => useUIStore.getState().setSubprocessExpanded(subIdx, v);

  const activeSection = useUIStore((s) => s.activeSections[subIdx] || 'streams');
  const setActiveSection = (sec: string) => useUIStore.getState().setActiveSection(subIdx, sec);

  const [confirmDel, setConfirmDel] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);

  const isPlacing = placementTarget === `sub_${subIdx}`;

  const update = (partial: Partial<ProcessNode>) => {
    onUpdate({ ...subprocess, ...partial });
  };

  const addStream = () => {
    const streams = [...(subprocess.streams || [])];
    streams.push({
      ...DEFAULT_STREAM,
      name: `Stream ${streams.length + 1}`,
    });
    update({ streams });
  };

  const updateStream = (sIdx: number, updated: Stream) => {
    const streams = [...(subprocess.streams || [])];
    streams[sIdx] = updated;
    update({ streams });
  };

  const deleteStream = (sIdx: number) => {
    const streams = (subprocess.streams || []).filter((_, i) => i !== sIdx);
    update({ streams });
    const a = useAnalysisStore.getState();
    a.setSelectedStreams(removeStreamFromSelection(a.selectedStreams, subIdx, sIdx));
  };

  // Build next options: all other process names
  const nextOptions = allProcessNames.filter((n) => n !== subprocess.name);
  const selectedNext = subprocess.next
    ? subprocess.next
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  return (
    <div className="sp-card" id={id}>
      {/* Header */}
      <div className="sp-header">
        <button
          className="pgl-toggle"
          onClick={() => {
            setExpanded(!expanded);
          }}
        >
          <span className={`collapsible-arrow ${expanded ? 'open' : ''}`}>▶</span>
        </button>

        <div className="pgl-title">
          <span className="pgl-level sp-level">{t('stream_table.headers.subprocess')}</span>
          <input
            type="text"
            className="sp-name-input"
            value={subprocess.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </div>

        <div className="pgl-controls">
          {/* Labelled: what the slider does was not clear without it. */}
          <label className="pgl-scale">
            <span className="pgl-scale-label">{t('ui.box_size_label')}</span>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.1}
              value={subprocess.box_scale || 1.5}
              onChange={(e) => update({ box_scale: parseFloat(e.target.value) })}
              title={t('ui.box_size', { v: subprocess.box_scale || 1.5 })}
              aria-label={t('ui.box_size', { v: subprocess.box_scale || 1.5 })}
            />
          </label>

          {/* An icon while idle, to keep the row short; spelled out while placing. */}
          <button
            className={`btn btn-sm ${isPlacing ? 'btn-primary' : 'icon-btn'}`}
            onClick={() => onPlaceRequest(isPlacing ? '' : `sub_${subIdx}`)}
            title={t('process.place')}
            aria-label={isPlacing ? t('process.done') : t('process.place')}
          >
            {isPlacing ? (
              <>
                <Check size={14} /> {t('process.done')}
              </>
            ) : (
              <MapPin size={14} />
            )}
          </button>

          {confirmDel ? (
            <span className="pgl-confirm">
              <button
                className="btn btn-sm btn-danger icon-btn"
                onClick={onDelete}
                aria-label={t('ui.confirm_delete')}
              >
                <Check size={14} />
              </button>
              <button
                className="btn btn-sm icon-btn"
                onClick={() => setConfirmDel(false)}
                aria-label={t('ui.cancel')}
              >
                <X size={14} />
              </button>
            </span>
          ) : (
            <button
              className="btn btn-sm icon-btn"
              onClick={() => setConfirmDel(true)}
              title={t('ui.confirm_delete')}
              aria-label={t('ui.confirm_delete')}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Expanded body */}
      {expanded && (
        <div className="sp-body">
          {/* Section tabs */}
          <div className="sp-tabs">
            {[
              { key: 'relationships', label: t('subprocess.next_processes') },
              { key: 'streams', label: t('data_collection.streams') },
              { key: 'notes', label: t('analysis.sections.notes') },
            ].map((tab) => (
              <button
                key={tab.key}
                className={`sp-tab ${activeSection === tab.key ? 'active' : ''}`}
                onClick={() => setActiveSection(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeSection === 'relationships' && (
            <div className="sp-section" style={{ padding: '8px 0' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {t('subprocess.next_processes')}
              </label>
              <div className="flex" style={{ flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                {nextOptions.length === 0 && (
                  <span style={{ fontSize: '11px', color: '#999' }}>
                    {t('subprocess.no_other_processes')}
                  </span>
                )}
                {nextOptions.map((opt) => {
                  const isSelected = selectedNext.includes(opt);
                  return (
                    <button
                      key={opt}
                      className={`se-var-pill ${isSelected ? 'active' : ''}`}
                      onClick={() => {
                        if (isSelected) {
                          update({ next: selectedNext.filter((n) => n !== opt).join(', ') });
                        } else {
                          update({ next: [...selectedNext, opt].join(', ') });
                        }
                      }}
                    >
                      {opt} {isSelected && '✓'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Streams */}
          {activeSection === 'streams' && (
            <div className="sp-section">
              <div className="flex justify-between items-center mb-sm">
                <span className="sp-section-title">
                  {t('data_collection.streams')} ({subprocess.streams?.length || 0})
                </span>
                <span className="flex gap-sm">
                  <button
                    className="btn btn-sm"
                    onClick={() => setModelOpen(true)}
                    title={t('process_model.button_hint')}
                  >
                    <Factory size={14} /> {t('process_model.button')}
                  </button>
                  <button className="btn btn-sm btn-primary" onClick={addStream}>
                    <Plus size={14} /> {t('subprocess.add_stream')}
                  </button>
                </span>
              </div>
              {modelOpen && (
                <ProcessModelDialog
                  onClose={() => setModelOpen(false)}
                  onAdd={(added) => update({ streams: [...(subprocess.streams || []), ...added] })}
                />
              )}
              {(subprocess.streams || []).map((stream, sIdx) => (
                <StreamEditor
                  key={sIdx}
                  id={`stream-editor-${subIdx}-${sIdx}`}
                  stream={stream}
                  onChange={(updated) => updateStream(sIdx, updated)}
                  onDelete={() => deleteStream(sIdx)}
                />
              ))}
            </div>
          )}

          {/* Parameters & Notes */}
          {activeSection === 'notes' && (
            <div className="sp-section">
              <div className="pgl-info-grid mb-sm">
                <div>
                  <label>{t('subprocess.density')}</label>
                  <input
                    type="text"
                    value={subprocess.extra_info?.density || ''}
                    onChange={(e) =>
                      update({
                        extra_info: {
                          ...(subprocess.extra_info || {}),
                          density: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div>
                  <label>{t('subprocess.pressure')}</label>
                  <input
                    type="text"
                    value={subprocess.extra_info?.pressure || ''}
                    onChange={(e) =>
                      update({
                        extra_info: {
                          ...(subprocess.extra_info || {}),
                          pressure: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div>
                  <label>{t('subprocess.water_in')}</label>
                  <input
                    type="text"
                    value={subprocess.extra_info?.water_content_in || ''}
                    onChange={(e) =>
                      update({
                        extra_info: {
                          ...(subprocess.extra_info || {}),
                          water_content_in: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div>
                  <label>{t('subprocess.water_out')}</label>
                  <input
                    type="text"
                    value={subprocess.extra_info?.water_content_out || ''}
                    onChange={(e) =>
                      update({
                        extra_info: {
                          ...(subprocess.extra_info || {}),
                          water_content_out: e.target.value,
                        },
                      })
                    }
                  />
                </div>
              </div>

              <label>{t('analysis.sections.notes')}</label>
              <textarea
                value={subprocess.extra_info?.notes || ''}
                onChange={(e) =>
                  update({
                    extra_info: {
                      ...(subprocess.extra_info || {}),
                      notes: e.target.value,
                    },
                  })
                }
                rows={3}
                style={{ width: '100%' }}
                placeholder={t('subprocess.notes_placeholder')}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
