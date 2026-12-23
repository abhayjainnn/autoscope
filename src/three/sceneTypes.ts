import type { AutomationLevel, StationType, SubSector } from '../types';

/** Plain data handed from the app to the 3D scene. This file must stay free of three.js imports. */
export interface SceneStation {
  id: string;
  type: StationType;
  level: AutomationLevel;
  operators: number;
  /** target rate / effective rate; 1 or more means the station cannot keep up. */
  utilization: number;
  effRate: number;
  /** False for paperwork, which happens beside the belt. */
  inFlow: boolean;
  /** Technology class installed here (catalogue id). */
  tech: string | null;
}

export interface SceneState {
  stations: SceneStation[];
  targetRate: number;
  bottleneckId: string | null;
  /** True when the slowest station misses the target rate. */
  short: boolean;
}

export interface SceneData {
  sector: SubSector;
  today: SceneState;
  after: SceneState | null;
  /** Station ids in the order their projects are installed. */
  order: string[];
}

export type SceneMode = 'today' | 'after';
export type SceneFailure = 'lost' | 'slow' | 'error';

export interface SceneOptions {
  data: SceneData;
  mode: SceneMode;
  view: 'hero' | 'analysis';
  /** False = still picture (visitor prefers reduced motion). */
  animate: boolean;
  /** Phones and small machines start with less detail. */
  lowPower: boolean;
  /** Prepare everything but show nothing until begin() is called, e.g. while an intro is playing. */
  hold?: boolean;
  /** Room to keep free around the model, in pixels. */
  padding?: { top?: number; right?: number; bottom?: number; left?: number };
  onReady?: () => void;
  onFail?: (why: SceneFailure) => void;
  /** Tap or click on a machine; null when the floor is hit. */
  onSelect?: (id: string | null) => void;
  onProduced?: (units: number) => void;
}

/** What the React side may call. Implemented by LineScene. */
export interface SceneHandle {
  /** Shows a scene that was created with `hold`. */
  begin(): void;
  setMode(mode: SceneMode): void;
  setRunning(running: boolean): void;
  setData(data: SceneData): void;
  setSelected(id: string | null): void;
  /** Starts in the final position, so the model lines up with the still picture it replaces. */
  skipEntrance(): void;
  /** Keeps an HTML element glued to a station; pass null to let go. */
  bindLabel(id: string, el: HTMLElement | null): void;
  dispose(): void;
}
