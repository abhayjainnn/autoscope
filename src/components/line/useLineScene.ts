import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { SceneData, SceneHandle, SceneMode, SceneOptions } from '../../three/sceneTypes';
import { rememberTooSlow, threeSupport } from '../../lib/threeSupport';

/**
 * off     3D is not for this device
 * loading the 3D code is on its way, or its first picture is being drawn
 * ready   3D is on screen
 * failed  something went wrong: show the fallback for good
 */
export type SceneStatus = 'off' | 'loading' | 'ready' | 'failed';

export interface LineSceneProps {
  /** Start only when true, e.g. after the logo intro. The code itself is fetched right away. */
  enabled: boolean;
  data: SceneData;
  mode: SceneMode;
  running: boolean;
  view: SceneOptions['view'];
  padding?: SceneOptions['padding'];
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  onProduced?: (units: number) => void;
  /** A still picture is already on screen: start in exactly the same position. */
  pictureShown?: boolean;
}

const load = () => import('../../three/LineScene');

/** Runs the 3D line inside a div and keeps it in step with React state. */
export function useLineScene(host: RefObject<HTMLElement>, props: LineSceneProps) {
  const [support] = useState(threeSupport);
  const [status, setStatus] = useState<SceneStatus>(support.use3d ? 'loading' : 'off');
  const scene = useRef<SceneHandle | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const labels = useRef(new Map<string, HTMLElement>());
  const binders = useRef(new Map<string, (el: HTMLElement | null) => void>());

  // Fetch early so that the model is ready when the intro ends.
  useEffect(() => { if (support.use3d) load().catch(() => {}); }, [support]);

  useEffect(() => {
    if (!support.use3d || !props.enabled) return;
    let gone = false;
    const stop = () => {
      scene.current?.dispose();
      scene.current = null;
    };
    load()
      .then(({ createLineScene }) => {
        if (gone || !host.current) return;
        const p = latest.current;
        const made = createLineScene(host.current, {
          data: p.data,
          mode: p.mode,
          view: p.view,
          padding: p.padding,
          animate: support.animate,
          lowPower: support.lowPower,
          onReady: () => { if (!gone) setStatus('ready'); },
          onFail: (why) => {
            if (gone) return;
            if (why === 'slow') rememberTooSlow();
            stop();
            setStatus('failed');
          },
          onSelect: p.onSelect ? (id) => latest.current.onSelect?.(id) : undefined,
          onProduced: (n) => latest.current.onProduced?.(n),
        });
        scene.current = made;
        made.setRunning(p.running);
        if (p.selected) made.setSelected(p.selected);
        if (p.pictureShown) made.skipEntrance();
        labels.current.forEach((el, id) => made.bindLabel(id, el));
      })
      .catch((e) => {
        console.warn('3D line unavailable, showing the flat version', e);
        if (!gone) { stop(); setStatus('failed'); }
      });
    return () => {
      gone = true;
      stop();
    };
  }, [props.enabled, support, host]);

  const drawn = useRef(props.data);
  useEffect(() => {
    if (drawn.current === props.data) return;
    drawn.current = props.data;
    scene.current?.setData(props.data);
  }, [props.data]);
  useEffect(() => { scene.current?.setMode(props.mode); }, [props.mode]);
  useEffect(() => { scene.current?.setRunning(props.running); }, [props.running]);
  useEffect(() => { scene.current?.setSelected(props.selected ?? null); }, [props.selected]);

  useEffect(() => { if (props.pictureShown && status === 'loading') scene.current?.skipEntrance(); }, [props.pictureShown, status]);

  /** Ref callback that glues an element to a station. */
  const label = useCallback((id: string) => {
    let f = binders.current.get(id);
    if (!f) {
      f = (el) => {
        if (el) labels.current.set(id, el);
        else labels.current.delete(id);
        scene.current?.bindLabel(id, el);
      };
      binders.current.set(id, f);
    }
    return f;
  }, []);

  return { status, label, animate: support.animate };
}
