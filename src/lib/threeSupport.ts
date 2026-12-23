/**
 * Decides whether this visitor gets the 3D line. When in doubt they get the picture or the flat version,
 * so 3D is only ever an upgrade on something that already works.
 */

/** Site-wide switch: set to false to ship the site without 3D. */
export const THREE_D_ON = true;

const KEY = 'autoscope-3d';

export interface ThreeSupport {
  use3d: boolean;
  /** False when the visitor prefers reduced motion: the model is shown standing still. */
  animate: boolean;
  /** Phones and small machines start with less detail. */
  lowPower: boolean;
}

function remembered(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function remember(value: 'on' | 'off' | 'slow') {
  try {
    sessionStorage.setItem(KEY, value);
  } catch {
    /* private window: decide again next time */
  }
}


export const prefersReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function hasGraphics(): boolean {
  try {
    const c = document.createElement('canvas');
    // Refuses software rendering, which would be far too slow.
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

let cached: ThreeSupport | null = null;

/** Call when 3D turned out too slow, so other pages do not try again during this visit. */
export function rememberTooSlow() {
  remember('slow');
  if (cached) cached = { ...cached, use3d: false };
}

export function threeSupport(): ThreeSupport {
  if (cached) return cached;
  if (typeof window === 'undefined') return { use3d: false, animate: false, lowPower: true };
  // ?3d=0 and ?3d=1 force either version for this visit, e.g. on an unknown projector laptop.
  const asked = new URLSearchParams(window.location.search).get('3d');
  if (asked === '0') remember('off');
  if (asked === '1') remember('on');
  const memory = remembered();
  const forced = memory === 'on';
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const blocked = memory === 'off' || memory === 'slow' || (!THREE_D_ON && !forced) || (!!nav.connection?.saveData && !forced);
  cached = {
    use3d: !blocked && hasGraphics(),
    animate: forced || !prefersReducedMotion(),
    lowPower: !!window.matchMedia?.('(pointer: coarse)').matches || (nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency ?? 8) <= 4,
  };
  return cached;
}
