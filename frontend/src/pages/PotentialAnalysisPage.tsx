/** PotentialAnalysisPage — main page assembling all analysis sub-components.
 *  1:1 port of the original Streamlit potential_analysis.py layout.
 */

import {
  CircleCheck,
  FileText,
  FolderOpen,
  LoaderCircle,
  RotateCcw,
  Save,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useEffect, useState, useRef, type ChangeEvent } from 'react';
import { useProjectStore } from '../store/projectStore';
import { loadProject } from '../store/loadProject';
import { useAnalysisStore } from '../store/analysisStore';
import { runEconomics, generateReport, loadEconDefaults } from '../api/analysis';
import { getStreamInfo } from '../utils/streamUtils';

import StreamSelector from '../components/analysis/StreamSelector';
import StreamDrawer from '../components/analysis/StreamDrawer';
import MediumQuickPick from '../components/analysis/MediumQuickPick';
import MapViewer from '../components/map/MapViewer';
import PinchMetrics from '../components/analysis/PinchMetrics';
import PinchCurvesChart from '../components/analysis/PinchCurvesChart';
import { usePinchLink } from '../store/pinchLinkStore';
import TemperatureIntervalDiagram from '../components/analysis/TemperatureIntervalDiagram';
import ScenarioComparison from '../components/analysis/ScenarioComparison';
import HPIOptimizationPanel from '../components/analysis/HPIOptimizationPanel';
import { useLiveCommand } from '../live/commands';
import { econReportData } from '../components/analysis/econModel';
import EconomicAnalysis from '../components/analysis/EconomicAnalysis';
import { HPISummary, PinchSummary } from '../components/analysis/SectionSummaries';
import Section from '../components/ui/Section';
import Part from '../components/ui/Part';
import CopCoverageChart from '../components/analysis/CopCoverageChart';
import HeatRecoveryToggle from '../components/analysis/HeatRecoveryToggle';
import DeferredNumberInput from '../components/ui/DeferredNumberInput';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '../hooks/useMediaQuery';
import { useAnalysisPipeline } from '../hooks/useAnalysisPipeline';

import './PotentialAnalysisPage.css';

import ChartHelpButton from '../components/ui/ChartHelpButton';

export default function PotentialAnalysisPage() {
  const { t, i18n } = useTranslation();
  const processes = useProjectStore((s) => s.state.processes);
  const pinchNotes = useProjectStore((s) => s.state.pinch_notes);
  const setPinchNotes = useProjectStore((s) => s.setPinchNotes);

  const selectedStreams = useAnalysisStore((s) => s.selectedStreams);
  const tMin = useAnalysisStore((s) => s.tMin);
  const showShifted = useAnalysisStore((s) => s.showShifted);
  const setTMin = useAnalysisStore((s) => s.setTMin);
  const setShowShifted = useAnalysisStore((s) => s.setShowShifted);
  const explain = usePinchLink((s) => s.explain);
  const setExplain = usePinchLink((s) => s.setExplain);
  const setProfileMode = useAnalysisStore((s) => s.setProfileMode);
  const pinchResult = useAnalysisStore((s) => s.pinchResult);
  const hpiOptimizationResult = useAnalysisStore((s) => s.hpiOptimizationResult);
  const pinchLoading = useAnalysisStore((s) => s.pinchLoading);
  const hpiResult = useAnalysisStore((s) => s.hpiResult);
  const energyDemands = useAnalysisStore((s) => s.energyDemands);

  const [moreInfoOpen, setMoreInfoOpen] = useState(false);
  // The classic HPI panel — the five technology archetypes at a single sink
  // temperature — is superseded by the optimisation panel below, which sweeps
  // them across every sink temperature. Kept behind a toggle rather than
  // removed, so it is one click away while it is still being compared against.
  const [hpiReset, setHpiReset] = useState(0);
  const [reportLoading, setReportLoading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Store actions
  const setAnalysisSelection = useProjectStore((s) => s.setAnalysisSelection);
  const setAnalysisDemands = useProjectStore((s) => s.setAnalysisDemands);
  const setAnalysisTMin = useProjectStore((s) => s.setAnalysisTMin);

  // Full project state for report
  const projectState = useProjectStore((s) => s.state);

  // 1. Unified Synchronization Logic: Sync UI (AnalysisStore) ↔ Project (ProjectStore)
  // We use a ref to store the last stringified state we synced to avoid infinite loops.
  const lastSyncedJsonRef = useRef<string>('');

  useEffect(() => {
    if (!projectState) return;

    // Detect if the change came from a "Load" (the ProjectStore state is different from what we last saw)
    const currentAnalysisData = {
      selected_streams: projectState.selected_streams || {},
      energy_demands: projectState.energy_demands || [],
      t_min: projectState.t_min ?? 10.0,
    };
    const psJson = JSON.stringify(currentAnalysisData);

    // If the project state has changed (e.g. from a file load), push it to the local UI store
    if (psJson !== lastSyncedJsonRef.current) {
      // Stream Selections
      useAnalysisStore.setState({ selectedStreams: currentAnalysisData.selected_streams });

      // Energy Demands (normalize for compatibility)
      const mappedDemands = currentAnalysisData.energy_demands.map((d: any) => ({
        heat_demand: d.heat_demand ?? d.heating_kW ?? 0,
        cooling_demand: d.cooling_demand ?? d.cooling_kW ?? 0,
        selected_heat_streams: d.selected_heat_streams ?? [],
        selected_cooling_streams: d.selected_cooling_streams ?? [],
      }));
      useAnalysisStore.setState({
        energyDemands:
          mappedDemands.length > 0 ? mappedDemands : useAnalysisStore.getState().energyDemands,
      });

      // ΔTmin
      if (currentAnalysisData.t_min !== tMin) {
        setTMin(currentAnalysisData.t_min);
      }

      lastSyncedJsonRef.current = psJson;
    }
  }, [projectState, tMin, setTMin]);

  // Sync BACK from UI → Project (only on local changes)
  useEffect(() => {
    const localData = {
      selected_streams: selectedStreams,
      energy_demands: energyDemands,
      t_min: tMin,
    };
    const localJson = JSON.stringify(localData);

    if (localJson !== lastSyncedJsonRef.current) {
      setAnalysisSelection(selectedStreams);
      setAnalysisDemands(energyDemands);
      setAnalysisTMin(tMin);
      lastSyncedJsonRef.current = localJson;
    }
  }, [
    selectedStreams,
    energyDemands,
    tMin,
    setAnalysisSelection,
    setAnalysisDemands,
    setAnalysisTMin,
  ]);

  const handleSaveProject = useCallback(() => {
    const blob = new Blob([JSON.stringify(projectState, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `heattransplan_state_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [projectState]);

  const handleLoadProject = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result as string);
          loadProject({ ...data, map_locked: true });
        } catch {
          alert(t('action_bar.invalid_file'));
        }
      };
      reader.readAsText(file);
      if (fileRef.current) fileRef.current.value = '';
    },
    [t]
  );

  const { streamsData, pinchError, getStreamsFromSelection } = useAnalysisPipeline();

  // Helper to build payload for report and map preview
  const buildReportPayload = useCallback(async () => {
    // The inputs start from the backend's defaults; without them (server not
    // reachable) the report goes without economics.
    const defaults = await loadEconDefaults().catch(() => null);
    const { econRefType, scenarios } = useAnalysisStore.getState();
    const econForm = useAnalysisStore.getState().econForm ?? defaults?.form ?? null;
    // The economics of each scenario's pump, computed by the backend.
    const econNumbers = await Promise.all(
      (scenarios || []).map((sc) =>
        econForm
          ? runEconomics(econForm, econRefType, sc.selectedHPPoints || [], sc.hpiOptimizationResult)
          : null
      )
    );
    return {
      language: i18n.language || 'en',
      project_notes: projectState.project_notes || '',
      pinch_notes: projectState.pinch_notes || '',
      map_snapshots_encoded: projectState.map_snapshots_encoded || {},
      map_center: projectState.map_center || [],
      map_zoom: projectState.map_zoom || 17.5,
      current_base: projectState.current_base || 'OpenStreetMap',
      processes: projectState.processes.map((p) => ({
        name: p.name || '',
        streams: p.streams || [],
      })),
      proc_groups: projectState.proc_groups || [],
      proc_group_names: projectState.proc_group_names || [],
      proc_group_coordinates: projectState.proc_group_coordinates || {},
      selected_streams: streamsData,
      pinch_result: pinchResult,
      heat_pumps: hpiResult?.heat_pumps || [],
      hpi_optimization_result: hpiOptimizationResult,
      energy_demands: energyDemands,
      t_min: tMin,
      // Include all saved scenarios in the report for comparison
      scenarios: (scenarios || []).map((sc, k) => ({
        name: sc.name,
        selected_streams: getStreamsFromSelection(sc.selectedStreams),
        pinch_result: sc.pinchResult,
        heat_pumps: sc.hpiResult?.heat_pumps || [],
        hpi_optimization_result: sc.hpiOptimizationResult || null,
        // Whatever was clicked on the optimization chart, so the report shows
        // that pump instead of the default one.
        selected_hp_points: sc.selectedHPPoints || [],
        energy_demands:
          sc.energyDemands?.map((d) => ({
            heat_demand: d.heat_demand,
            cooling_demand: d.cooling_demand,
          })) || [],
        t_min: sc.tMin,
        recovery_pct: sc.recoveryPct ?? 100,
        // The economic analysis of this scenario's pump, with the inputs from
        // the Economic analysis section, translated and formatted here.
        economics: econForm ? econReportData(t, econForm, econRefType, econNumbers[k]) : null,
      })),
    };
  }, [
    projectState,
    streamsData,
    pinchResult,
    hpiResult,
    hpiOptimizationResult,
    energyDemands,
    tMin,
    getStreamsFromSelection,
    t,
    i18n.language,
  ]);

  // Handle report generation
  const handleGenerateReport = useCallback(async () => {
    setReportLoading(true);
    try {
      const payload = await buildReportPayload();
      const blob = await generateReport(payload);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'heat_integration_report.html';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Report generation failed:', err);
      alert(t('analysis.messages.report_failed'));
    } finally {
      setReportLoading(false);
    }
  }, [buildReportPayload, t]);

  // The AI gets the report as HTML instead of a download; the report says an AI made it.
  useLiveCommand('generate_report', async () => {
    const blob = await generateReport({ ...(await buildReportPayload()), created_by_ai: true });
    return { html: await blob.text() };
  });
  useLiveCommand('reset_heat_pumps', () => {
    const s = useAnalysisStore.getState();
    s.setCopFormula(null);
    s.setSelectedHPPoints([]);
    setHpiReset((n) => n + 1);
    return { ok: true };
  });

  const scenarios = useAnalysisStore((s) => s.scenarios);
  const activeScenarioId = useAnalysisStore((s) => s.activeScenarioId);
  const saveScenario = useAnalysisStore((s) => s.saveScenario);
  const loadScenario = useAnalysisStore((s) => s.loadScenario);
  const deleteScenario = useAnalysisStore((s) => s.deleteScenario);
  const renameScenario = useAnalysisStore((s) => s.renameScenario);
  const setStreamsForProcess = useAnalysisStore((s) => s.setStreamsForProcess);
  const toggleStreamSelection = useAnalysisStore((s) => s.toggleStreamSelection);

  const [scenarioName, setScenarioName] = useState('');
  const [editingScenarioIdx, setEditingScenarioIdx] = useState<number | null>(null);
  const [selectionActive] = useState(true);
  const isMobile = useIsMobile();

  // Auto-calculated default scenario name
  const defaultScenarioName = t('ui.scenario_default', { n: scenarios.length + 1 });

  const handleSaveScenario = () => {
    saveScenario(scenarioName.trim() || defaultScenarioName);
    setScenarioName('');
  };

  const handleRenameScenario = (idx: number, newName: string) => {
    if (!newName.trim()) return;
    renameScenario(idx, newName.trim());
    setEditingScenarioIdx(null);
  };

  const handleMapProcessesSelect = useCallback(
    (pIdxs: number[], val: boolean) => {
      pIdxs.forEach((pIdx) => setStreamsForProcess(pIdx, val, processes));
    },
    [setStreamsForProcess, processes]
  );

  const handleMapSelectionToggle = useCallback(
    (pIdx: number, si: number) => {
      toggleStreamSelection(pIdx, si);
    },
    [toggleStreamSelection]
  );

  const selectedCount = Object.values(selectedStreams).filter(Boolean).length;

  return (
    <div className="pa-page">
      <div className="pa-header-row">
        <h1 className="pa-title">{t('analysis.title')}</h1>

        {/* Scenarios - Inline */}
        <div className="pa-scenario-bar">
          <div className="pa-scenario-pills">
            {scenarios.map((scen: any, idx: number) => {
              const isActive = scen.id === activeScenarioId;
              return (
                <div
                  key={scen.id || idx}
                  className={`pa-scenario-pill ${isActive ? 'active' : ''}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    background: isActive ? 'var(--primary)' : 'var(--bg)',
                    color: isActive ? 'var(--text-on-primary)' : 'var(--text-main)',
                    border: '1px solid',
                    borderColor: isActive ? 'var(--primary-hover)' : 'var(--border)',
                    padding: '3px 10px',
                    borderRadius: '16px',
                    fontSize: '0.8rem',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.2s',
                  }}
                >
                  {editingScenarioIdx === idx ? (
                    <input
                      autoFocus
                      defaultValue={scen.name}
                      onBlur={(e) => handleRenameScenario(idx, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRenameScenario(idx, e.currentTarget.value);
                        if (e.key === 'Escape') setEditingScenarioIdx(null);
                      }}
                      style={{
                        border: 'none',
                        background: 'var(--bg)',
                        padding: '0 4px',
                        fontSize: 'inherit',
                        width: '80px',
                        color: 'var(--text-main)',
                      }}
                    />
                  ) : (
                    <span
                      style={{ cursor: 'pointer', fontWeight: 600 }}
                      onClick={() => loadScenario(idx)}
                      onDoubleClick={() => setEditingScenarioIdx(idx)}
                      title={t('ui.scenario_hint')}
                    >
                      {scen.name}
                    </span>
                  )}
                  <button
                    className="pa-scenario-delete"
                    aria-label={`Delete ${scen.name}`}
                    onClick={() => deleteScenario(idx)}
                    style={{ color: isActive ? '#bfdbfe' : '#94a3b8' }}
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="pa-scenario-save">
            <input
              type="text"
              className="pa-scenario-input"
              placeholder={t('analysis.placeholders.scenario_name')}
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveScenario()}
            />
            <button className="pa-scenario-save-btn" onClick={handleSaveScenario}>
              {t('analysis.buttons.save')}
            </button>
          </div>
        </div>

        <div className="pa-header-actions">
          <button className="btn btn-sm" onClick={handleSaveProject} title={t('ui.save_json')}>
            <Save size={14} /> {t('analysis.buttons.save')}
          </button>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }} title={t('ui.load_json')}>
            <FolderOpen size={14} /> {t('analysis.buttons.load')}
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              onChange={handleLoadProject}
              style={{ display: 'none' }}
            />
          </label>
          <div style={{ width: 1, height: 20, background: 'var(--border)', margin: '0 4px' }} />
          <button
            className="pa-btn-report"
            disabled={reportLoading}
            onClick={handleGenerateReport}
            style={{ padding: '6px 14px', fontSize: '0.8rem' }}
          >
            {reportLoading ? (
              <>
                <LoaderCircle size={14} className="pa-spin" /> {t('analysis.buttons.generating')}
              </>
            ) : (
              <>
                <FileText size={14} /> {t('analysis.buttons.report')}
              </>
            )}
          </button>
        </div>
      </div>

      <Part
        n={2}
        title={t('analysis.parts.integration')}
        input={t('analysis.parts.integration_in')}
        actions={
          <ResetButton
            hint={t('analysis.controls.reset_pinch_hint')}
            onClick={() => {
              setTMin(10);
              setProfileMode('net_load');
              setShowShifted(true);
              setExplain(true);
            }}
          />
        }
      >
        {/* Top row: Streams | Map. The current energy supply (EnergyDemands)
            is switched off for now. */}
        <div className="pa-top-row">
          <div className="pa-top-col pa-col-streams">
            <StreamSelector />
          </div>
          <div className="pa-top-col pa-col-map" style={{ position: 'relative' }}>
            <MapViewer
              key="pa-mini-map"
              height={isMobile ? 'clamp(260px, 45vh, 400px)' : '420px'}
              center={
                projectState.map_center?.length === 2
                  ? (projectState.map_center as [number, number])
                  : [51.707937580921694, 8.772205607882668]
              }
              zoom={Math.max(1, (projectState.map_zoom || 17) - 1.5)}
              locked={true}
              processes={projectState.processes}
              groups={projectState.proc_groups || []}
              groupNames={projectState.proc_group_names || []}
              groupCoordinates={projectState.proc_group_coordinates || {}}
              baseTile={projectState.current_base || 'OpenStreetMap'}
              sitePlan={projectState.site_plan}
              onClick={() => {}}
              onMoveEnd={() => {}}
              bearing={projectState.map_bearing}
              subprocessMapExpanded={{}}
              childMapExpanded={{}}
              // Selection API
              selectionActive={selectionActive}
              selectedStreams={selectedStreams}
              onProcessesSelect={handleMapProcessesSelect}
              onSelectionToggle={handleMapSelectionToggle}
            />
          </div>
        </div>

        {processes.length === 0 ? (
          <div className="pa-info-box">{t('analysis.messages.no_processes')}</div>
        ) : streamsData.length < 2 ? (
          <div className="pa-info-box">
            {t('analysis.messages.need_more_streams')}
            {selectedCount > 0 && (
              <div className="pa-data-status">
                <strong>{t('ui.data_status')}</strong>
                {Object.entries(selectedStreams)
                  .filter(([, v]) => v)
                  .map(([key]) => {
                    if (!key.startsWith('stream_')) return null;
                    const parts = key.split('_');
                    const pIdx = parseInt(parts[1], 10);
                    const sIdx = parseInt(parts[2], 10);
                    if (pIdx >= processes.length) return null;
                    const proc = processes[pIdx];
                    const streams = proc.streams ?? [];
                    if (sIdx >= streams.length) return null;
                    const stream = streams[sIdx];
                    const info = getStreamInfo(stream);
                    const procName = proc.name || `Subprocess ${pIdx + 1}`;
                    const streamName = stream.name || `Stream ${sIdx + 1}`;
                    const missing: string[] = [];
                    if (info.tin === null) missing.push('Tin');
                    if (info.tout === null) missing.push('Tout');
                    if (info.CP === null) {
                      if (info.mdot === null) missing.push('ṁ');
                      if (info.cp === null) missing.push('cp');
                      missing.push('(or CP)');
                    }
                    return (
                      <div key={key} className={missing.length > 0 ? 'pa-missing' : 'pa-complete'}>
                        {missing.length > 0 ? (
                          <>
                            <TriangleAlert size={14} /> {procName} - {streamName}: {t('ui.missing')}{' '}
                            {missing.join(', ')}
                          </>
                        ) : (
                          <>
                            <CircleCheck size={14} /> {procName} - {streamName}:{' '}
                            {t('ui.complete_data')}
                          </>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        ) : (
          <>
            {pinchLoading && <div className="pa-loading">{t('analysis.messages.running')}</div>}
            {pinchError && (
              <div className="pa-error">
                {t('analysis.messages.error')} {pinchError}
              </div>
            )}

            {pinchResult && (
              <>
                {/* Pinch analysis: controls, metrics, curves, summary */}
                {/* Controls row: toggle + ΔTmin + metrics */}
                <div className="pa-controls-row">
                  <label className="pa-toggle-label">
                    <input
                      type="checkbox"
                      checked={showShifted}
                      onChange={(e) => setShowShifted(e.target.checked)}
                    />
                    {t('analysis.controls.show_shifted')}
                  </label>
                  <label className="pa-toggle-label">
                    <input
                      type="checkbox"
                      checked={explain}
                      onChange={(e) => setExplain(e.target.checked)}
                    />
                    {t('analysis.controls.show_explanations')}
                  </label>

                  <label className="pa-input-label pa-tmin-label">
                    ΔTmin
                    {/* Handed on once typing stops, so "1" on the way to
                        "12" does not rerun the whole analysis. */}
                    <DeferredNumberInput
                      min={1}
                      max={50}
                      step={1}
                      value={tMin}
                      onCommit={setTMin}
                      className="pa-number-input pa-tmin-input"
                    />
                  </label>
                </div>

                <PinchMetrics />

                {/* With or without heat recovery: the right plot below and the
                      heat pump integration in part 2 follow it. */}
                <div className="pa-recovery-row">
                  <HeatRecoveryToggle />
                  {/* One medium per side in one click. */}
                  <MediumQuickPick />
                </div>

                {/* Composite curves and GCC as one figure on one temperature axis */}
                <PinchCurvesChart />
                <PinchSummary />
              </>
            )}
          </>
        )}
      </Part>

      {pinchResult && streamsData.length >= 2 && (
        <>
          <Part
            n={3}
            title={t('analysis.parts.heat_pump')}
            input={t('analysis.parts.heat_pump_in')}
            actions={
              <>
                <ChartHelpButton
                  inline
                  title={t('analysis.charts.hpi_title')}
                  description={
                    <>
                      {t('optimization.desc_hp_simulates')}
                      <br />
                      <br />
                      <strong>{t('optimization.title_model_information')}:</strong>{' '}
                      {t('optimization.desc_model_information')}
                      <br />
                      <br />
                      <strong>{t('optimization.title_pockets')}:</strong>{' '}
                      {t('optimization.desc_hp_pockets')}
                    </>
                  }
                />
                <StreamDrawer />
                <ResetButton
                  hint={t('analysis.controls.reset_hpi_hint')}
                  onClick={() => {
                    const s = useAnalysisStore.getState();
                    s.setCopFormula(null);
                    s.setSelectedHPPoints([]);
                    // Remounts the panel, so its filters and sorting start over.
                    setHpiReset((n) => n + 1);
                  }}
                />
              </>
            }
          >
            {/* Heat Integration Analysis Optimization */}
            <HPIOptimizationPanel key={hpiReset} />
            <HPISummary />
          </Part>

          {/* Renders its own Part, since its banner carries the reset button. */}
          <EconomicAnalysis />

          <Section title={<h3 className="pa-section-title">{t('analysis.sections.notes')}</h3>}>
            <textarea
              className="pa-notes-textarea"
              value={pinchNotes ?? ''}
              onChange={(e) => setPinchNotes(e.target.value)}
              placeholder={t('analysis.placeholders.notes')}
              rows={4}
            />
          </Section>

          {/* More information */}
          <details
            className="pa-details pa-more-info"
            open={moreInfoOpen}
            onToggle={(e) => setMoreInfoOpen((e.target as HTMLDetailsElement).open)}
          >
            <summary>{t('analysis.more_info')}</summary>
            <TemperatureIntervalDiagram />
            <CopCoverageChart />
          </details>

          {/* Scenario Comparison View */}
          {scenarios.length >= 2 && (
            <Section
              title={<h3 className="pa-section-title">{t('analysis.sections.scenarios')}</h3>}
            >
              <ScenarioComparison />
            </Section>
          )}
        </>
      )}
    </div>
  );
}

/** The reset button at the right of a section heading; a button, so it does not fold the section. */
function ResetButton({ hint, onClick }: { hint: string; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className="econ-reset" onClick={onClick} title={hint}>
      <RotateCcw size={13} /> {t('economics.reset')}
    </button>
  );
}
