import { Check, ChevronUp, Map as MapIcon, MapPin, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProcessNode } from '../../types/process';
import SubprocessCard from './SubprocessCard';
import { useUIStore } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import { useAnalysisStore } from '../../store/analysisStore';
import { reindexPlans, removeProcesses } from '../../utils/processIndex';
import './ProcessGroupList.css';

interface GroupCoords {
  lat?: string | number | null;
  lon?: string | number | null;
  hours?: string;
  box_scale?: string | number;
}

interface Props {
  processes: ProcessNode[];
  groups: number[][];
  groupNames: string[];
  groupCoordinates: Record<string, GroupCoords>;
  onProcessesChange: (p: ProcessNode[]) => void;
  onGroupsChange: (g: number[][]) => void;
  onGroupNamesChange: (n: string[]) => void;
  onGroupCoordinatesChange: (c: Record<string, GroupCoords>) => void;
  onPlaceRequest: (target: string) => void;
  placementTarget: string | null;
  subprocessMapExpanded: Record<number, boolean>;
  onSubprocessMapToggle: (gIdx: number) => void;
  /** A process was deleted: what is kept by process index moves up by one. */
  onGroupDeleted?: (gIdx: number) => void;

  expandedGroups?: Set<number>;
  onExpandedGroupsChange?: (set: Set<number>) => void;
}

export default function ProcessGroupList({
  processes,
  groups,
  groupNames,
  groupCoordinates,
  onProcessesChange,
  onGroupsChange,
  onGroupNamesChange,
  onGroupCoordinatesChange,
  onPlaceRequest,
  placementTarget,
  subprocessMapExpanded,
  onSubprocessMapToggle,
  onGroupDeleted,

  expandedGroups = new Set(),
  onExpandedGroupsChange,
}: Props) {
  const { t } = useTranslation();
  // On a site plan the positions are not geographic: no latitude/longitude.
  const hasPlan = useProjectStore((s) => !!s.state.site_plan);
  const [infoExpanded, setInfoExpanded] = useState<Set<number>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const toggleGroup = (idx: number) => {
    // If we're clicking an already expanded group, collapse it
    if (expandedGroups.has(idx)) {
      if (subprocessMapExpanded[idx]) {
        onSubprocessMapToggle(idx);
      }
      onExpandedGroupsChange?.(new Set()); // Collapse all
    } else {
      // Otherwise, ONLY expand the new one
      onExpandedGroupsChange?.(new Set([idx]));
    }
  };

  const toggleInfo = (idx: number) => {
    setInfoExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const updateGroupName = (gIdx: number, name: string) => {
    const names = [...groupNames];
    names[gIdx] = name;
    onGroupNamesChange(names);
  };

  const updateGroupCoord = (gIdx: number, field: string, value: string | number) => {
    const coords = { ...groupCoordinates };
    coords[gIdx] = { ...(coords[gIdx] || {}), [field]: value };
    onGroupCoordinatesChange(coords);
  };

  /** Drop these processes from the project, keeping group members and stream selection in step. */
  const applyRemoval = (removed: number[], groupsAfter: number[][]) => {
    const next = removeProcesses(
      removed,
      processes,
      groupsAfter,
      useAnalysisStore.getState().selectedStreams
    );
    onProcessesChange(next.processes);
    onGroupsChange(next.groups);
    useAnalysisStore.getState().setSelectedStreams(next.selection);
  };

  // Diagram backgrounds follow their process or subprocess to its new index;
  // a deleted one's background goes with it.
  const dropPlans = (group: number | null, subs: number[]) => {
    const store = useProjectStore.getState();
    const plans = store.state.canvas_plans;
    if (plans && Object.keys(plans).length) store.setCanvasPlans(reindexPlans(plans, group, subs));
  };

  const deleteGroup = (gIdx: number) => {
    const newGroups = groups.filter((_, i) => i !== gIdx);
    const newNames = groupNames.filter((_, i) => i !== gIdx);
    const newCoords = { ...groupCoordinates };
    delete newCoords[gIdx];
    // Re-index coordinates
    const reindexed: Record<string, GroupCoords> = {};
    Object.keys(newCoords).forEach((k) => {
      const oldIdx = parseInt(k);
      const newIdx = oldIdx > gIdx ? oldIdx - 1 : oldIdx;
      reindexed[newIdx] = newCoords[oldIdx];
    });
    applyRemoval(groups[gIdx] ?? [], newGroups);
    dropPlans(gIdx, groups[gIdx] ?? []);
    onGroupNamesChange(newNames);
    onGroupCoordinatesChange(reindexed);
    // The open card and diagram follow their process to its new index; the
    // deleted one's close instead of showing another process in its place.
    onExpandedGroupsChange?.(
      new Set([...expandedGroups].filter((i) => i !== gIdx).map((i) => (i > gIdx ? i - 1 : i)))
    );
    onGroupDeleted?.(gIdx);
    setConfirmDelete(null);
  };

  const addSubprocess = (gIdx: number) => {
    const newProcesses = [...processes];
    const newSub: ProcessNode = {
      name: t('data_collection.default_subprocess', { n: newProcesses.length + 1 }),
      lat: '',
      lon: '',
      box_scale: 1.5,
      next: '',
      hours: '',
      extra_info: { notes: '' },
      streams: [],
      children: [],
    };
    const newIdx = newProcesses.length;
    newProcesses.push(newSub);

    const newGroups = [...groups];
    newGroups[gIdx] = [...newGroups[gIdx], newIdx];

    onProcessesChange(newProcesses);
    onGroupsChange(newGroups);
  };

  const updateSubprocess = (subIdx: number, updated: ProcessNode) => {
    const newProcesses = [...processes];
    newProcesses[subIdx] = updated;
    onProcessesChange(newProcesses);
  };

  const deleteSubprocess = (gIdx: number, subIdx: number) => {
    const remaining = groups[gIdx].filter((i) => i !== subIdx);
    if (remaining.length === 0) {
      // Last one out: the group goes too, and takes this subprocess with it
      deleteGroup(gIdx);
      return;
    }
    applyRemoval(
      [subIdx],
      groups.map((g, i) => (i === gIdx ? remaining : g))
    );
    dropPlans(null, [subIdx]);
  };

  return (
    <div className="pgl">
      {groups.map((subIdxs, gIdx) => {
        const expanded = expandedGroups.has(gIdx);
        const showInfo = infoExpanded.has(gIdx);
        const gCoords = groupCoordinates[gIdx] || {};
        const isPlacing = placementTarget === `group_${gIdx}`;

        return (
          <div key={gIdx} className="pgl-group card" id={`group-list-item-${gIdx}`}>
            {/* Group header */}
            <div className="pgl-group-header">
              <button
                className="pgl-toggle"
                onClick={() => toggleGroup(gIdx)}
                title={expanded ? 'Collapse' : 'Expand'}
              >
                <span className={`collapsible-arrow ${expanded ? 'open' : ''}`}>▶</span>
              </button>

              <div className="pgl-title">
                <span className="pgl-level">{t('stream_table.headers.process')}</span>
                <input
                  type="text"
                  className="pgl-name-input"
                  value={groupNames[gIdx] || ''}
                  onChange={(e) => updateGroupName(gIdx, e.target.value)}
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
                    value={gCoords.box_scale ?? 1.5}
                    onChange={(e) =>
                      updateGroupCoord(gIdx, 'box_scale', parseFloat(e.target.value))
                    }
                    title={t('ui.box_size', { v: gCoords.box_scale ?? 1.5 })}
                    aria-label={t('ui.box_size', { v: gCoords.box_scale ?? 1.5 })}
                  />
                </label>

                {/* An icon while idle, to keep the row short; spelled out while placing. */}
                <button
                  className={`btn btn-sm ${isPlacing ? 'btn-primary' : 'icon-btn'}`}
                  onClick={() => onPlaceRequest(isPlacing ? '' : `group_${gIdx}`)}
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

                <span className="pgl-badge">
                  {subIdxs.length} {t('data_collection.sub_short')}
                </span>

                {confirmDelete === gIdx ? (
                  <span className="pgl-confirm">
                    <button
                      className="btn btn-sm btn-danger icon-btn"
                      onClick={() => deleteGroup(gIdx)}
                      aria-label={t('ui.confirm_delete')}
                    >
                      <Check size={14} />
                    </button>
                    <button
                      className="btn btn-sm icon-btn"
                      onClick={() => setConfirmDelete(null)}
                      aria-label={t('ui.cancel')}
                    >
                      <X size={14} />
                    </button>
                  </span>
                ) : (
                  <button
                    className="btn btn-sm icon-btn"
                    onClick={() => setConfirmDelete(gIdx)}
                    title={t('ui.delete_group')}
                    aria-label={t('ui.delete_group')}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Expanded content */}
            {expanded && (
              <div className="pgl-group-body">
                {/* Info section */}
                <div className="pgl-section">
                  <div className="pgl-section-header" onClick={() => toggleInfo(gIdx)}>
                    <span className={`collapsible-arrow ${showInfo ? 'open' : ''}`}>▶</span>
                    <span>{t('process.info')}</span>
                  </div>
                  {showInfo && (
                    <div className="pgl-info-grid">
                      {!hasPlan && (
                        <>
                          <div>
                            <label>{t('process.lat')}</label>
                            <input
                              type="text"
                              value={gCoords.lat || ''}
                              onChange={(e) => updateGroupCoord(gIdx, 'lat', e.target.value)}
                            />
                          </div>
                          <div>
                            <label>{t('process.lon')}</label>
                            <input
                              type="text"
                              value={gCoords.lon || ''}
                              onChange={(e) => updateGroupCoord(gIdx, 'lon', e.target.value)}
                            />
                          </div>
                        </>
                      )}
                      <div>
                        <label>{t('process.hours')}</label>
                        <input
                          type="text"
                          value={gCoords.hours || ''}
                          onChange={(e) => updateGroupCoord(gIdx, 'hours', e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Subprocesses */}
                <div className="pgl-section">
                  <div className="pgl-section-header pgl-sub-header">
                    <span>
                      {t('process.subprocesses')} ({subIdxs.length})
                    </span>
                    <div className="flex gap-xs">
                      <button
                        className="btn btn-sm icon-btn"
                        aria-label={t('process.toggle_all')}
                        onClick={() => {
                          const state = useUIStore.getState();
                          const anyExpanded = subIdxs.some((si) =>
                            state.expandedSubprocesses.has(si)
                          );
                          subIdxs.forEach((si) => state.setSubprocessExpanded(si, !anyExpanded));
                        }}
                        title={t('process.toggle_all')}
                      >
                        ↕
                      </button>
                      <button
                        className={`btn btn-sm icon-btn ${subprocessMapExpanded[gIdx] ? 'btn-primary' : ''}`}
                        onClick={() => onSubprocessMapToggle(gIdx)}
                        title={
                          subprocessMapExpanded[gIdx]
                            ? t('process.hide_map')
                            : t('process.show_map')
                        }
                        aria-label={
                          subprocessMapExpanded[gIdx]
                            ? t('process.hide_map')
                            : t('process.show_map')
                        }
                      >
                        {subprocessMapExpanded[gIdx] ? (
                          <ChevronUp size={14} />
                        ) : (
                          <MapIcon size={14} />
                        )}
                      </button>
                      <button
                        className="btn btn-sm btn-primary"
                        onClick={() => addSubprocess(gIdx)}
                      >
                        <Plus size={14} /> {t('process.add')}
                      </button>
                    </div>
                  </div>

                  {subIdxs.map((si) => {
                    const sub = processes[si];
                    if (!sub) return null;
                    return (
                      <SubprocessCard
                        key={si}
                        id={`sub-card-${si}`}
                        subprocess={sub}
                        subIdx={si}
                        groupIdx={gIdx}
                        allProcessNames={subIdxs.map((idx) => processes[idx]?.name).filter(Boolean)}
                        onUpdate={(updated) => updateSubprocess(si, updated)}
                        onDelete={() => deleteSubprocess(gIdx, si)}
                        onPlaceRequest={onPlaceRequest}
                        placementTarget={placementTarget}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {groups.length === 0 && (
        <div className="pgl-empty">
          <p>{t('process.empty_hint')}</p>
        </div>
      )}
    </div>
  );
}
