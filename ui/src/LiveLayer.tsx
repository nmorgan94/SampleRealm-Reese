// What moves with the sound, but the rope, on one canvas: a canvas or a layer for each makes the page's update cost
// several times as much
import { createContext, useContext, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { areaInEditor } from '@samplerealm/modules/editor/editorRoot.ts';
import { usePixelRatio } from '@samplerealm/modules/editor/hooks.ts';
import type { Rect } from '@samplerealm/modules/editor/layout.ts';
import { LOW_POWER_TICKS_PER_DRAW, pageLowPower } from '@samplerealm/modules/editor/lowPower.ts';
import { UPDATE_HZ } from '@samplerealm/modules/editor/meter.ts';
import type { Live, ReeseBackend } from './backend.ts';

// How far past its element a drawing may reach
const OVERHANG = 8;

export interface Drawing {
  // Drawn again when this changes
  key: string;
  // All it draws on. This and draw are from its element's top left corner
  area: Rect;
  draw: (context: CanvasRenderingContext2D) => void;
}

interface Item {
  element: RefObject<HTMLElement>;
  now: (live: Live) => Drawing | null;
  place?: Rect;
  drawn?: { key: string; area: Rect };
}

// Longer than the meter's ticks are apart in low power
const LOW_POWER_WAIT_MS = (1000 * (LOW_POWER_TICKS_PER_DRAW + 0.5)) / UPDATE_HZ;

export function createLiveLayer(backend: ReeseBackend) {
  const items = new Set<Item>();
  let live: Live | undefined;
  let context: CanvasRenderingContext2D | null = null;
  // Set while a change waits for the meter, in low power: the page is then updated once for both
  let waiting: number | undefined;

  const erase = ({ place, drawn }: Item) => {
    if (place && drawn) context?.clearRect(place.left + drawn.area.left, place.top + drawn.area.top, drawn.area.width, drawn.area.height);
  };

  const refresh = (item: Item) => {
    if (!context || !live || !item.element.current) return;
    const drawing = item.now(live);
    if (drawing?.key === item.drawn?.key) return;

    erase(item);
    item.drawn = undefined;
    if (!drawing) return;

    item.drawn = drawing;
    item.place ??= areaInEditor(item.element.current, context.canvas.parentElement!);
    context.save();
    context.translate(item.place.left, item.place.top);
    drawing.draw(context);
    context.restore();
  };

  const refreshAll = () => {
    window.clearTimeout(waiting);
    waiting = undefined;
    items.forEach(refresh);
  };

  const redrawAll = () => {
    items.forEach((item) => {
      erase(item);
      item.drawn = undefined;
      refresh(item);
    });
  };

  return {
    // Only as big as what's drawn on it, as its memory is for its whole size
    attach: (canvas: HTMLCanvasElement, pixelRatio: number) => {
      const places = [...items].map(({ element }) => areaInEditor(element.current!, canvas.parentElement!));
      const left = Math.min(...places.map((place) => place.left)) - OVERHANG;
      const top = Math.min(...places.map((place) => place.top)) - OVERHANG;
      const width = Math.max(...places.map((place) => place.left + place.width)) + OVERHANG - left;
      const height = Math.max(...places.map((place) => place.top + place.height)) + OVERHANG - top;

      Object.assign(canvas.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context = canvas.getContext('2d');
      context?.scale(pixelRatio, pixelRatio);
      context?.translate(-left, -top);
      redrawAll();
      // Text drawn before its font arrived
      void document.fonts.ready.then(redrawAll);

      const stop = backend.onLive((next) => {
        live = next;
        if (pageLowPower().on()) waiting ??= window.setTimeout(refreshAll, LOW_POWER_WAIT_MS);
        else refreshAll();
      });
      return () => {
        stop();
        window.clearTimeout(waiting);
        waiting = undefined;
        context = null;
      };
    },
    add: (item: Item) => {
      items.add(item);
      return () => {
        erase(item);
        items.delete(item);
      };
    },
    refresh: (item: Item) => (waiting === undefined ? refresh(item) : refreshAll()),
  };
}

type LiveLayer = ReturnType<typeof createLiveLayer>;

export const LiveLayerContext = createContext<LiveLayer | null>(null);

export function LiveLayerCanvas({ layer }: { layer: LiveLayer }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pixelRatio = usePixelRatio();
  useEffect(() => layer.attach(canvas.current!, pixelRatio), [layer, pixelRatio]);

  return <canvas ref={canvas} className="pointer-events-none absolute" aria-hidden />;
}

// Draws over an element, which stays where it is. Asked with each live state, and after the component is redrawn
export function useLiveDrawing(element: RefObject<HTMLElement>, now: Item['now']) {
  const layer = useContext(LiveLayerContext);
  const item = useRef<Item>({ element, now });
  item.current.now = now;

  useLayoutEffect(() => layer?.add(item.current), [layer]);
  useLayoutEffect(() => layer?.refresh(item.current));

  return () => layer?.refresh(item.current);
}
