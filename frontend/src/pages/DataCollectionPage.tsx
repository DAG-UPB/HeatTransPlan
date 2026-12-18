import { ListTree, Map as MapIcon } from 'lucide-react';
import client from '../api/client';
import { useState, useCallback, useEffect, useMemo } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { useAnalysisStore } from '../store/analysisStore';

import MapViewer from '../components/map/MapViewer';
import type { ProcessNode } from '../types/process';
import ProcessGroupList from '../components/process/ProcessGroupList';
import ActionBar, { type AddressMatch } from '../components/io/ActionBar';
import StreamDataTable from '../components/analysis/StreamDataTable';
import './DataCollectionPage.css';
import { PartBanner } from '../components/ui/Part';
import CollectionHelp from '../components/ui/CollectionHelp';
import { useIsMobile } from '../hooks/useMediaQuery';
import { orphanProcesses, removeProcesses, withoutIndex } from '../utils/processIndex';
import { haversineDistance } from '../utils/geoUtils';

export default function DataCollectionPage() {
  const { t } = useTranslation();
  const state = useProjectStore((s) => s.state);
  const setMapCenter = useProjectStore((s) => s.setMapCenter);
  const setMapZoom = useProjectStore((s) => s.setMapZoom);
  const setMapLocked = useProjectStore((s) => s.setMapLocked);
  const setCurrentBase = useProjectStore((s) => s.setCurrentBase);
  const setProcesses = useProjectStore((s) => s.setProcesses);
  const setGroups = useProjectStore((s) => s.setGroups);
  const setGroupNames = useProjectStore((s) => s.setGroupNames);

  const selectedStreams = useAnalysisStore((s) => s.selectedStreams);
  const setSelectedStreams = useAnalysisStore((s) => s.setSelectedStreams);

  const [uiMode, setUiMode] = useState<'select' | 'analyze'>(
    state.map_locked ? 'analyze' : 'select'
  );

  // Below 900px the editor and the map can't sit side by side — they become
  // two panes the user switches between instead of a squeezed split view.
  const isMobile = useIsMobile();
  const [mobilePane, setMobilePane] = useState<'editor' | 'map'>('map');

  const [addressSearch, setAddressSearch] = useState('');
  const [addressMatches, setAddressMatches] = useState<AddressMatch[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Auto-sync UI mode with map_locked state (e.g., when loading files), while
  // rendering rather than in an effect, so the wrong mode is never drawn.
  const [lockedSeen, setLockedSeen] = useState(state.map_locked);
  if (lockedSeen !== state.map_locked) {
    setLockedSeen(state.map_locked);
    setUiMode(state.map_locked ? 'analyze' : 'select');
  }

  // Upgrade legacy box scales automatically if loaded from local storage. Once,
  // on the project as it is when the page opens: read from the stores
  // directly, so the effect depends on nothing.
  useEffect(() => {
    const { state, setProcesses, setGroups } = useProjectStore.getState();
    const { selectedStreams, setSelectedStreams } = useAnalysisStore.getState();
    let changed = false;
    const processes = [...state.processes];
    processes.forEach((p, i) => {
      if (p.box_scale == null || parseFloat(String(p.box_scale)) < 1.5) {
        processes[i] = { ...p, box_scale: 1.5 };
        changed = true;
      }
      if (p.children) {
        p.children.forEach((c, ci) => {
          if (c.box_scale == null || parseFloat(String(c.box_scale)) < 1.2) {
            processes[i].children![ci] = { ...c, box_scale: 1.2 };
            changed = true;
          }
        });
      }
    });

    const groups = { ...state.proc_group_coordinates };
    Object.keys(groups).forEach((k) => {
      const g = groups[parseInt(k)];
      if (g && (g.box_scale == null || parseFloat(String(g.box_scale)) < 1.5)) {
        groups[parseInt(k)] = { ...g, box_scale: 1.5 };
        changed = true;
      }
    });

    if (changed) {
      setProcesses(processes);
      useProjectStore.getState().setGroupCoordinates(groups);
    }

    // Deletes before the fix in ProcessGroupList left the node in `processes`,
    // so it kept turning up in the potential analysis. Clear those leftovers once.
    const orphans = orphanProcesses(processes, state.proc_groups);
    if (orphans.length) {
      const next = removeProcesses(orphans, processes, state.proc_groups, selectedStreams);
      setProcesses(next.processes);
      setGroups(next.groups);
      setSelectedStreams(next.selection);
    }
  }, []);

  // Placement state
  const [placementTarget, setPlacementTarget] = useState<string | null>(null);

  // Measure state
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<[number, number][]>([]);
  const [measureResult, setMeasureResult] = useState<string | null>(null);

  // Subprocess map view toggles
  const [openDiagram, setSubprocessMapExpanded] = useState<Record<number, boolean>>({});
  // Deleting a process here moves the open diagram with it (onGroupDeleted);
  // one whose process went another way (an AI command, another case loaded)
  // is not drawn, so the map is not left empty and frozen.
  const groupCount = state.proc_groups.length;
  const subprocessMapExpanded = useMemo(
    () => Object.fromEntries(Object.entries(openDiagram).filter(([k]) => +k < groupCount)),
    [openDiagram, groupCount]
  );

  const [showTutorial, setShowTutorial] = useState(false);
  const expandedGroups = useUIStore((s) => s.expandedGroups);
  const setExpandedGroups = (val: Set<number>) => useUIStore.getState().setGroupsExpanded(val);

  const handleElementDoubleClick = useCallback(
    (type: 'group' | 'sub' | 'child' | 'stream', id: any, subId?: any) => {
      let pIdx = -1;
      let targetGIdx = -1;

      if (type === 'group') targetGIdx = id;
      else if (type === 'sub') {
        pIdx = id;
        targetGIdx = state.proc_groups.findIndex((g) => g.includes(pIdx));
      } else if (type === 'child') {
        pIdx = id.subIdx;
        targetGIdx = state.proc_groups.findIndex((g) => g.includes(pIdx));
      } else if (type === 'stream') {
        pIdx = id;
        targetGIdx = state.proc_groups.findIndex((g) => g.includes(pIdx));
      }

      if (targetGIdx !== -1) {
        // ONLY expand this group
        setExpandedGroups(new Set([targetGIdx]));

        if (pIdx !== -1) {
          // ONLY expand this subprocess
          useUIStore.getState().setSubprocessExpanded(pIdx, true);
          useUIStore.getState().setActiveSection(pIdx, 'streams');
        }

        // Scroll with a slightly longer delay to allow expansion to paint
        setTimeout(() => {
          let scrollTargetId = `group-list-item-${targetGIdx}`;
          if (type === 'stream' && subId !== undefined) {
            scrollTargetId = `stream-editor-${pIdx}-${subId}`;
          } else if (pIdx !== -1) {
            scrollTargetId = `sub-card-${pIdx}`;
          }

          const el = document.getElementById(scrollTargetId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            // Highlight it briefly?
            el.style.outline = '2px solid var(--accent-primary)';
            setTimeout(() => {
              el.style.outline = 'none';
            }, 2000);
          }
        }, 300);
      }
    },
    [state.proc_groups]
  );

  // Resizable sidebar state
  const [sidebarWidth, setSidebarWidth] = useState(350);
  const [isResizing, setIsResizing] = useState(false);

  const startResizing = useCallback(() => {
    setIsResizing(true);
  }, []);

  const stopResizing = useCallback(() => {
    setIsResizing(false);
  }, []);

  const resize = useCallback(
    (e: MouseEvent | TouchEvent) => {
      if (!isResizing) return;
      // Touch and mouse report the pointer position differently; the drag is
      // otherwise identical. `.dc-resizer` sets touch-action:none so the browser
      // doesn't try to scroll the page out from under the drag.
      const clientX = 'touches' in e ? e.touches[0]?.clientX : e.clientX;
      if (clientX == null) return;
      // Limit width between 200 and 800
      setSidebarWidth(Math.max(200, Math.min(800, clientX)));
    },
    [isResizing]
  );

  useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', resize);
      window.addEventListener('mouseup', stopResizing);
      window.addEventListener('touchmove', resize);
      window.addEventListener('touchend', stopResizing);
      window.addEventListener('touchcancel', stopResizing);
    }
    return () => {
      window.removeEventListener('mousemove', resize);
      window.removeEventListener('mouseup', stopResizing);
      window.removeEventListener('touchmove', resize);
      window.removeEventListener('touchend', stopResizing);
      window.removeEventListener('touchcancel', stopResizing);
    };
  }, [isResizing, resize, stopResizing]);

  const lockMap = useCallback(
    (center: [number, number], zoom: number) => {
      setMapCenter(center);
      setMapZoom(zoom);
      setMapLocked(true);
      setUiMode('analyze');
      // Locking is the hand-off from "find the site" to "describe the process",
      // so move the mobile view to the editor with it.
      setMobilePane('editor');
      setStatusMsg('Map locked — click on map to place processes');
    },
    [setMapCenter, setMapZoom, setMapLocked]
  );

  const unlockMap = useCallback(() => {
    setMapLocked(false);
    setUiMode('select');
    setPlacementTarget(null);
    setMeasureMode(false);
    setMobilePane('map');
    setStatusMsg(null);
  }, [setMapLocked]);

  const addProcessGroup = useCallback(() => {
    const processes = [...state.processes];
    const groups = [...state.proc_groups];
    const groupNames = [...state.proc_group_names];
    // Create a new empty subprocess (level 0 processes contain subprocesses)
    const newProcess = {
      name: t('data_collection.default_subprocess', { n: processes.length + 1 }),
      lat: '',
      lon: '',
      box_scale: 1.5,
      next: '',
      hours: '',
      extra_info: { notes: '' },
      streams: [],
      children: [],
    };
    const newIdx = processes.length;
    processes.push(newProcess);
    groups.push([newIdx]);
    groupNames.push(t('data_collection.default_process', { n: groups.length }));

    setProcesses(processes);
    setGroups(groups);
    setGroupNames(groupNames);
    setStatusMsg(t('data_collection.added_process', { n: groups.length }));
  }, [state, setProcesses, setGroups, setGroupNames, t]);

  // The map goes to the first match; the others stay in a list to pick from,
  // since a name like "Universität Kassel" can match several places.
  const goTo = useCallback(
    (match: AddressMatch) => {
      setMapCenter([parseFloat(match.lat), parseFloat(match.lon)]);
      setMapZoom(17);
      setStatusMsg(t('ui.found', { name: match.display_name }));
    },
    [setMapCenter, setMapZoom, t]
  );

  const handleAddressSearch = useCallback(async () => {
    if (!addressSearch.trim()) return;
    try {
      // Through the app's own server, not from the browser: OpenStreetMap
      // then never sees the visitor's address, and the server keeps to its
      // usage policy (one search a second, the app named).
      const resp = await client.post<{
        results: { display_name: string; lat: number; lon: number }[];
      }>('/api/geo/search', { query: addressSearch });
      const data: AddressMatch[] = resp.data.results.map((r) => ({
        display_name: r.display_name,
        lat: String(r.lat),
        lon: String(r.lon),
      }));
      setAddressMatches(data);
      if (data.length > 0) {
        goTo(data[0]);
      } else {
        setStatusMsg(t('ui.no_results'));
      }
    } catch {
      setAddressMatches([]);
      setStatusMsg(t('ui.search_failed'));
    }
  }, [addressSearch, goTo, t]);

  // Handle map click (for placement or measurement)
  const handleMapClick = useCallback(
    (lat: number, lon: number) => {
      if (placementTarget) {
        // Place process at clicked coordinates
        const processes = [...state.processes];
        // Parse target: "group_N", "sub_N", "child_N_M"
        if (placementTarget.startsWith('group_')) {
          const gIdx = parseInt(placementTarget.split('_')[1]);
          const coords = { ...state.proc_group_coordinates };
          const prevLat = parseFloat(String(coords[gIdx]?.lat ?? ''));
          const prevLon = parseFloat(String(coords[gIdx]?.lon ?? ''));
          coords[gIdx] = {
            ...(coords[gIdx] || {}),
            lat: lat.toString(),
            lon: lon.toString(),
          };
          useProjectStore.getState().setGroupCoordinates(coords);

          // A subprocess belongs to its process, so placing the process takes
          // its subprocesses with it, each keeping its offset so the diagram
          // holds its shape. Without this they stayed at their old coordinates
          // and the process arrived on its own.
          if (!isNaN(prevLat) && !isNaN(prevLon)) {
            const dLat = lat - prevLat;
            const dLon = lon - prevLon;
            const shift = (node: ProcessNode): ProcessNode => {
              const nLat = parseFloat(String(node.lat ?? ''));
              const nLon = parseFloat(String(node.lon ?? ''));
              const moved =
                isNaN(nLat) || isNaN(nLon)
                  ? node
                  : { ...node, lat: (nLat + dLat).toString(), lon: (nLon + dLon).toString() };
              return moved.children?.length
                ? { ...moved, children: moved.children.map(shift) }
                : moved;
            };
            let touched = false;
            (state.proc_groups[gIdx] || []).forEach((si) => {
              if (!processes[si]) return;
              processes[si] = shift(processes[si]);
              touched = true;
            });
            if (touched) setProcesses(processes);
          }
        } else if (placementTarget.startsWith('child_')) {
          const parts = placementTarget.split('_');
          const subIdx = parseInt(parts[1]);
          const childIdx = parseInt(parts[2]);
          processes[subIdx] = { ...processes[subIdx] };
          processes[subIdx].children = [...(processes[subIdx].children || [])];
          processes[subIdx].children[childIdx] = {
            ...processes[subIdx].children[childIdx],
            lat: lat.toString(),
            lon: lon.toString(),
          };
          setProcesses(processes);
        } else {
          // sub_N — place subprocess
          const subIdx = parseInt(placementTarget.split('_')[1]);
          processes[subIdx] = {
            ...processes[subIdx],
            lat: lat.toString(),
            lon: lon.toString(),
          };
          setProcesses(processes);
        }
        setPlacementTarget(null);
        setStatusMsg('Placed successfully');
      } else if (measureMode) {
        const newPoints = [...measurePoints, [lat, lon] as [number, number]];
        setMeasurePoints(newPoints);
        if (newPoints.length === 2) {
          // Straight distance, measured as the click goes (the exported
          // distance matrix comes from the backend).
          const [lat1, lon1] = newPoints[0];
          const [lat2, lon2] = newPoints[1];
          const d = haversineDistance(lat1, lon1, lat2, lon2);
          const distStr = d >= 1000 ? `${(d / 1000).toFixed(2)} km` : `${d.toFixed(1)} m`;
          setMeasureResult(`Distance: ${distStr}`);
          setMeasureMode(false);
          setMeasurePoints([]);
        }
      }
    },
    [placementTarget, measureMode, measurePoints, state, setProcesses]
  );

  return (
    <div className="dc-page">
      {/* Step 1 of the app, in the same form as Potential Analysis' parts 2–4. */}
      <PartBanner
        n={1}
        title={t('appshell.nav.data_collection')}
        input={t('data_collection.part_in')}
      />

      {/* Action bar */}
      <ActionBar
        uiMode={uiMode}
        statusMsg={
          placementTarget
            ? `Click on map to place ${placementTarget}`
            : measureMode
              ? `Click ${2 - measurePoints.length} point(s) to measure`
              : measureResult || statusMsg
        }
        onMeasureToggle={() => {
          setMeasureMode(!measureMode);
          setMeasurePoints([]);
          setMeasureResult(null);
        }}
        measureActive={measureMode}
        currentBase={state.current_base || 'OpenStreetMap'}
        onBaseChange={(b) => setCurrentBase(b)}
        onLockMap={lockMap}
        onUnlockMap={unlockMap}
        onAddProcess={addProcessGroup}
        addressSearch={addressSearch}
        onAddressSearchChange={setAddressSearch}
        onAddressSearchSubmit={handleAddressSearch}
        addressMatches={addressMatches}
        onAddressPick={goTo}
        showHelp={showTutorial}
        onHelpToggle={() => setShowTutorial(!showTutorial)}
      />

      {/* Pane switcher — only reachable on narrow screens, where the split
          view collapses and the two panes take turns. */}
      {isMobile && (
        <div className="dc-pane-switch" role="tablist" aria-label={t('ui.data_collection_view')}>
          <button
            role="tab"
            aria-selected={mobilePane === 'editor'}
            className={mobilePane === 'editor' ? 'active' : ''}
            onClick={() => setMobilePane('editor')}
          >
            <ListTree size={14} /> {t('ui.pane_processes')}
          </button>
          <button
            role="tab"
            aria-selected={mobilePane === 'map'}
            className={mobilePane === 'map' ? 'active' : ''}
            onClick={() => setMobilePane('map')}
          >
            <MapIcon size={14} /> {t('ui.pane_map')}
          </button>
        </div>
      )}

      <div className="dc-layout">
        {/* Left panel — process editor */}
        <div
          className="dc-left"
          hidden={isMobile && mobilePane !== 'editor'}
          style={isMobile ? undefined : { width: sidebarWidth, flex: 'none' }}
        >
          {uiMode === 'select' ? (
            <div className="dc-select-controls">
              <p className="dc-hint">
                <Trans i18nKey="action_bar.lock_map_hint">
                  Pan and zoom the map, then click <strong>Lock map</strong> to begin editing
                  processes.
                </Trans>
              </p>
            </div>
          ) : (
            <>
              <ProcessGroupList
                processes={state.processes}
                groups={state.proc_groups}
                groupNames={state.proc_group_names}
                groupCoordinates={state.proc_group_coordinates}
                onProcessesChange={setProcesses}
                onGroupsChange={setGroups}
                onGroupNamesChange={setGroupNames}
                onGroupCoordinatesChange={(c) => useProjectStore.getState().setGroupCoordinates(c)}
                expandedGroups={expandedGroups}
                onExpandedGroupsChange={setExpandedGroups}
                onPlaceRequest={(target) => {
                  setPlacementTarget(target);
                  setStatusMsg(`Click on map to place ${target}`);
                }}
                placementTarget={placementTarget}
                subprocessMapExpanded={subprocessMapExpanded}
                onSubprocessMapToggle={(gIdx) =>
                  setSubprocessMapExpanded((prev) => ({
                    [gIdx]: !prev[gIdx],
                  }))
                }
                onGroupDeleted={(gIdx) =>
                  setSubprocessMapExpanded((prev) => withoutIndex(prev, gIdx))
                }
              />
            </>
          )}
        </div>

        {/* Resizer handle — there is nothing to resize once the panes stack */}
        {!isMobile && (
          <div
            className="dc-resizer"
            onMouseDown={startResizing}
            onTouchStart={startResizing}
            role="separator"
            aria-orientation="vertical"
            aria-label={t('ui.resize_panel')}
          />
        )}

        {/* Right panel — map.
            Unmounted rather than hidden on mobile: Leaflet measures its
            container on init and comes up zero-sized if that container is
            display:none, so it has to mount only when it is actually visible. */}
        {(!isMobile || mobilePane === 'map') && (
          <div className="dc-right" style={{ position: 'relative' }}>
            <CollectionHelp isOpen={showTutorial} onClose={() => setShowTutorial(false)} />
            {/* Removed redundant search bar — integrated into ActionBar */}

            <MapViewer
              // Desktop: the panel's height, so the map's bottom edge (with the
              // OpenStreetMap credit its licence asks for) is in view; never
              // below 480px on a short window.
              height={isMobile ? 'clamp(280px, 58vh, 480px)' : 'max(100%, 480px)'}
              center={
                state.map_center?.length === 2
                  ? (state.map_center as [number, number])
                  : [51.707937580921694, 8.772205607882668]
              }
              zoom={state.map_zoom || 17}
              locked={uiMode === 'analyze'}
              // The analysis map opens on the area last seen here.
              rememberView
              processes={state.processes}
              groups={state.proc_groups}
              groupNames={state.proc_group_names}
              groupCoordinates={state.proc_group_coordinates}
              baseTile={state.current_base || 'OpenStreetMap'}
              onClick={handleMapClick}
              onMoveEnd={(center, zoom) => {
                if (uiMode === 'select') {
                  setMapCenter(center);
                  setMapZoom(zoom);
                }
              }}
              bearing={state.map_bearing}
              onRotateEnd={(b) => useProjectStore.getState().setMapBearing(b)}
              subprocessMapExpanded={subprocessMapExpanded}
              childMapExpanded={{}}
              onProcessesChange={setProcesses}
              onGroupCoordinatesChange={(c) => useProjectStore.getState().setGroupCoordinates(c)}
              sitePlan={state.site_plan}
              onSitePlanChange={(p) => useProjectStore.getState().setSitePlan(p)}
              canvasPlans={state.canvas_plans}
              onCanvasPlansChange={(p) => useProjectStore.getState().setCanvasPlans(p)}
              onElementDoubleClick={handleElementDoubleClick}
              selectedStreams={selectedStreams}
              onProcessesSelect={(idxs, val) => {
                const next = { ...selectedStreams };
                idxs.forEach((pi) => {
                  const p = state.processes[pi];
                  if (!p || !p.streams) return;
                  p.streams.forEach((_, si) => {
                    next[`stream_${pi}_${si}`] = val;
                  });
                });
                setSelectedStreams(next);
              }}
              allowMultiMove={true}
            />

            {/* Legend — directly below the map — VERY COMPACT */}
            {state.processes.some(
              (p) =>
                (p.streams || []).length > 0 ||
                (p.children || []).some((c) => (c.streams || []).length > 0)
            ) && (
              <div
                style={{
                  padding: '4px 10px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 15,
                  flexWrap: 'wrap',
                  borderBottom: '1px solid var(--border)',
                  background: 'var(--surface)',
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                  }}
                >
                  {t('data_collection.legend')}
                </span>
                {/* Cold scale */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                    {t('data_collection.cold')}
                  </span>
                  <div
                    style={{
                      width: 40,
                      height: 8,
                      borderRadius: 4,
                      background: 'linear-gradient(to right, rgb(100,150,255), rgb(0,30,180))',
                    }}
                  />
                </div>
                {/* Hot scale */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                    {t('data_collection.hot')}
                  </span>
                  <div
                    style={{
                      width: 40,
                      height: 8,
                      borderRadius: 4,
                      background: 'linear-gradient(to right, rgb(255,120,120), rgb(180,0,0))',
                    }}
                  />
                </div>
                {/* Size */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {[3, 5, 8].map((r) => (
                    <svg
                      key={r}
                      width={r * 2 + 2}
                      height={r * 2 + 2}
                      style={{ display: 'block', flexShrink: 0 }}
                    >
                      <circle
                        cx={r + 1}
                        cy={r + 1}
                        r={r}
                        fill="rgba(150,150,150,0.45)"
                        stroke="var(--border-strong)"
                        strokeWidth={1}
                      />
                    </svg>
                  ))}
                  <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>
                    {t('data_collection.q_power')}
                  </span>
                </div>
              </div>
            )}

            {/* Notes */}
            <div className="card mt-md">
              <label>{t('data_collection.project_notes')}</label>
              <textarea
                value={state.project_notes || ''}
                onChange={(e) => useProjectStore.getState().setProjectNotes(e.target.value)}
                rows={4}
                style={{ width: '100%', marginTop: 4 }}
              />
            </div>

            {/* Stream data table — below project notes so it gets all remaining space */}
            <StreamDataTable
              processes={state.processes}
              groups={state.proc_groups}
              groupNames={state.proc_group_names}
              groupCoordinates={state.proc_group_coordinates}
            />
          </div>
        )}
      </div>

      {/* Page-level so the help toggle works from either mobile pane, not just
          the one the map happens to be in. */}
    </div>
  );
}
