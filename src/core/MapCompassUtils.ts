export interface MapViewport {
  centerX: number;
  centerZ: number;
  zoom: number;
}

export interface CompassMarkerInfo {
  markerBearingDeg: number;
  camBearingDeg: number;
  relDeg: number; // [-180, 180], positive = right of center, negative = left
  distance: number;
}

/**
 * Computes bearing, camera-relative angle, and horizontal distance from player to a map marker.
 * Convention matches GameEngine: yaw = 0 faces North (-Z, 0°), yaw = -PI/2 faces East (+X, 90°).
 */
export function computeCompassMarkerOffset(
  playerPos: { x: number; z: number },
  cameraYaw: number,
  marker: { x: number; z: number }
): CompassMarkerInfo {
  const dx = marker.x - playerPos.x;
  const dz = marker.z - playerPos.z;
  const distance = Math.hypot(dx, dz);
  const markerBearingDeg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const camBearingDeg = (((-cameraYaw * 180) / Math.PI) % 360 + 360) % 360;
  const relDeg = ((markerBearingDeg - camBearingDeg + 540) % 360) - 180;
  return { markerBearingDeg, camBearingDeg, relDeg, distance };
}

/**
 * Clamps map zoom to [1, 6] and keeps the visible viewport inside [-halfSize, halfSize].
 */
export function clampMapViewport(
  centerX: number,
  centerZ: number,
  zoom: number,
  halfSize: number
): MapViewport {
  const z = Math.max(1, Math.min(6, Number.isFinite(zoom) ? zoom : 1));
  const viewHalf = halfSize / z;
  const maxOffset = Math.max(0, halfSize - viewHalf);
  return {
    centerX: Math.max(-maxOffset, Math.min(maxOffset, Number.isFinite(centerX) ? centerX : 0)),
    centerZ: Math.max(-maxOffset, Math.min(maxOffset, Number.isFinite(centerZ) ? centerZ : 0)),
    zoom: z
  };
}

export function worldToMapCanvas(
  wx: number,
  wz: number,
  vp: MapViewport,
  canvasW: number,
  canvasH: number,
  halfSize: number
): { x: number; y: number } {
  const viewHalf = halfSize / vp.zoom;
  return {
    x: ((wx - (vp.centerX - viewHalf)) / (viewHalf * 2)) * canvasW,
    y: ((wz - (vp.centerZ - viewHalf)) / (viewHalf * 2)) * canvasH
  };
}

export function mapCanvasToWorld(
  cx: number,
  cy: number,
  vp: MapViewport,
  canvasW: number,
  canvasH: number,
  halfSize: number
): { x: number; z: number } {
  const viewHalf = halfSize / vp.zoom;
  return {
    x: vp.centerX - viewHalf + (cx / canvasW) * (viewHalf * 2),
    z: vp.centerZ - viewHalf + (cy / canvasH) * (viewHalf * 2)
  };
}
