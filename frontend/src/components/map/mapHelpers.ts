/** Small pure helpers for the map: tile sources, box icons, stream colours. */

import L from 'leaflet';
import { escapeHtml } from '../../utils/safeHtml';
import type { ProcessNode } from '../../types/process';
import type { GroupCoords } from './types';
import { boxLayout } from './connectionRoute';

/** The map's tile sources. Only OpenStreetMap: the Google satellite tiles
 *  were used without Google's API or terms, and are off until a licensed
 *  source is chosen (docs/changelog.md, 2026-12-18). A project saved with
 *  another base shows OpenStreetMap. */
export const TILE_URLS: Record<string, string> = {
  OpenStreetMap: '/api/tiles/{z}/{x}/{y}.png',
};

/** The credit each source's licence asks for, shown on the map. */
export const TILE_ATTRIBUTION: Record<string, string> = {
  OpenStreetMap:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
};

export function createDivIcon(
  _emoji: string,
  label: string,
  _color: string,
  scale: number = 1.0,
  isSelected: boolean = true,
  isMultiSelected: boolean = false,
  markerType: string = '',
  markerId: string = ''
) {
  // The same size the arrows between boxes reckon with (boxLayout).
  const { shown, fs, px, py, width, height } = boxLayout(label, scale);
  const opacity = isSelected ? 1.0 : 0.4;

  const borderColor = isMultiSelected ? 'var(--warning)' : isSelected ? '#1b5e20' : '#1b5e20';
  const bg = isMultiSelected ? 'var(--brand-magenta)' : isSelected ? '#2e7d32' : '#1b5e20';
  const borderWeight = isMultiSelected ? '3px' : '1px';
  const textColor = '#ffffff'; // Always white for green markers for best contrast

  const dataAttrs = markerType
    ? `data-marker-type="${escapeHtml(markerType)}" data-marker-id="${escapeHtml(markerId)}"`
    : '';

  return L.divIcon({
    className: 'custom-marker',
    html: `<div class="draggable-marker" ${dataAttrs} title="${escapeHtml(label)}" style="background:${bg};color:${textColor};padding:${py}px ${px}px;border-radius:4px;font-size:${fs}px;font-weight:600;white-space:nowrap;width:${width}px;height:${height}px;text-align:center;display:flex;align-items:center;justify-content:center;border:${borderWeight} solid ${borderColor};box-shadow:var(--shadow-sm);opacity:${opacity};transition:background 0.23s,opacity 0.23s;cursor:grab;user-select:none">
      ${escapeHtml(shown)}
    </div>`,
    iconSize: [width, height],
    iconAnchor: [width / 2, height / 2],
  });
}

/** A process as a small square with its name in small type underneath, for
 *  maps that only show where things are (the analysis map), where the named
 *  boxes covered the stream circles. A long name is shortened; the whole name
 *  is the tooltip the map adds. */
export const DOT_SIZE = 12;
export const DOT_NAME_CHARS = 16;
export function createDotIcon(name: string, isSelected: boolean = true) {
  const shown = name.length > DOT_NAME_CHARS ? `${name.slice(0, DOT_NAME_CHARS - 1)}…` : name;
  return L.divIcon({
    className: 'map-dot-icon',
    html: `<div class="map-dot" style="opacity:${isSelected ? 1 : 0.4}"></div><div class="map-dot-name" style="opacity:${isSelected ? 1 : 0.6}">${escapeHtml(shown)}</div>`,
    iconSize: [DOT_SIZE, DOT_SIZE],
    iconAnchor: [DOT_SIZE / 2, DOT_SIZE / 2],
  });
}

export function streamColor(
  isHot: boolean,
  t: number,
  isSelected: boolean
): { fill: string; stroke: string } {
  if (!isSelected) {
    return {
      fill: 'rgba(180,180,180,0.3)',
      stroke: 'rgba(150,150,150,0.4)',
    };
  }
  if (isHot) {
    const r = 255;
    const g = Math.round(120 - t * 120);
    const b = Math.round(120 - t * 120);
    return {
      fill: `rgba(${r},${g},${b},0.88)`,
      stroke: `rgba(${Math.round(r * 0.6)},0,0,0.95)`,
    };
  } else {
    const r = Math.round(100 - t * 80);
    const g = Math.round(150 - t * 120);
    const b = 255;
    return {
      fill: `rgba(${r},${g},${b},0.88)`,
      stroke: `rgba(0,${Math.round(g * 0.4)},${Math.round(b * 0.6)},0.95)`,
    };
  }
}

/** The boxes a box selection takes: the processes (as all their subprocess
 *  indices) and subprocesses whose box lies inside, with their marker ids for
 *  moving them together. Only boxes that are drawn count: while a diagram is
 *  open that is just its own subprocesses, the other processes are hidden. */
export function boxesInSelection(
  inBox: (latlng: [number, number]) => boolean,
  groups: number[][],
  groupCoordinates: Record<string, GroupCoords>,
  processes: ProcessNode[],
  subprocessMapExpanded: Record<number, boolean>,
  diagramOpen: boolean
): { idxs: number[]; ids: string[] } {
  const idxs: number[] = [];
  const ids: string[] = [];
  const openSubs = new Set(groups.filter((_, gIdx) => subprocessMapExpanded[gIdx]).flat());

  if (!diagramOpen) {
    groups.forEach((subIdxs, gIdx) => {
      const gc = groupCoordinates[gIdx];
      if (gc && gc.lat && gc.lon) {
        if (inBox([parseFloat(String(gc.lat)), parseFloat(String(gc.lon))])) {
          idxs.push(...subIdxs);
          ids.push(`group-${gIdx}`);
        }
      }
    });
  }

  processes.forEach((p, pi) => {
    if (diagramOpen && !openSubs.has(pi)) return;
    if (p.lat && p.lon) {
      if (inBox([parseFloat(String(p.lat)), parseFloat(String(p.lon))])) {
        idxs.push(pi);
        ids.push(`sub-${pi}`);
      }
    }
  });
  return { idxs, ids };
}
