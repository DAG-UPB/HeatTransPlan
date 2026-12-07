/** The view the Data Collection map last showed (centre, zoom and its size on
 *  screen), so the analysis map opens on the same area. In memory only, for
 *  this visit: nothing of it is saved with the project. */

export interface MapView {
  center: [number, number];
  zoom: number;
  /** The map's size in px; without a width only the height is matched. */
  width?: number;
  height: number;
}

let last: MapView | null = null;

export const rememberMapView = (v: MapView) => {
  last = v;
};

export const lastMapView = () => last;

/** The same area on a map of another size: the same centre, zoomed out (or
 *  in) so the whole area fits, on the map's quarter steps. */
export function sameArea(v: MapView, width: number, height: number) {
  const ratio = Math.min(v.width ? width / v.width : Infinity, height / v.height);
  const zoom = Math.floor((v.zoom + Math.log2(ratio)) * 4) / 4;
  return { center: v.center, zoom: Math.min(24, Math.max(1, zoom)) };
}
