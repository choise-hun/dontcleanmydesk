import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { notes, type CollageState, type Item, type Placement } from '@/data/notes';
import { collageConfig, getSpread, type CanvasSize, type Point2D } from '@/desk/preview/collageLayout';
import { createCollagePhysics, type InteractionPose } from '@/desk/preview/collagePhysics';
import { collageAlgoConfig as config, openBookCollage, pageSide, toDegrees, toRadians } from './collageAlgo';

export interface BookSceneProps {
  bookId: string;
  size: CanvasSize;
  items: Item[];
  open: (id: string) => void;
  onError: () => void;
  // WP-5: filterActive?: boolean suppresses saves; intruder?: CollagePiece | null is transient.
}

export function applyPhysicsChanges(
  state: CollageState,
  changes: ReadonlyMap<string, InteractionPose>,
  touched: ReadonlySet<string>,
  savedPlacements: readonly Placement[],
  aspect: number,
  now: number,
): CollageState {
  const savedById = new Map(savedPlacements.map(p => [p.itemId, p]));
  return {
    ...state,
    placements: state.placements.map(p => {
      const pose = changes.get(p.itemId);
      if (!pose) return p;
      const baseTouchedAt = Math.max(p.touchedAt, savedById.get(p.itemId)?.touchedAt ?? 0);
      return {
        ...p,
        x: pose.x,
        y: pose.y,
        z: pose.z,
        scale: pose.scale,
        pageSide: pageSide(pose, aspect),
        rotation: toDegrees(pose.rotation),
        touchedAt: touched.has(p.itemId) ? Math.max(now, baseTouchedAt) : baseTouchedAt,
        updatedAt: Math.max(now, p.updatedAt + 1),
      };
    }),
  };
}

export function reconcileSavedPlacement(state: CollageState, saved: Placement | undefined): CollageState {
  if (!saved || saved.removedAt !== null) return state;
  return {
    ...state,
    placements: state.placements.map(p =>
      p.itemId === saved.itemId && p.removedAt === null
        ? { ...p, touchedAt: Math.max(p.touchedAt, saved.touchedAt), updatedAt: Math.max(p.updatedAt, saved.updatedAt) }
        : p,
    ),
  };
}

export function useBookCollage({ bookId, size, items, open, onError }: BookSceneProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const spread = useMemo(() => getSpread(size), [size]);
  const [initialSession] = useState(() => {
    const before = notes.getSnapshot().collageStates.find(s => s.bookId === bookId) ?? null;
    const state = openBookCollage(bookId, items, before, size, Date.now());
    return { state, dirty: state !== before, counted: new Set<string>(), closed: false };
  });
  const sessionRef = useRef({ ...initialSession });
  const [poses, setPoses] = useState<readonly InteractionPose[]>([]);
  // Content edits and seen-count refreshes must not reset the running physics engine.
  const identity = JSON.stringify(items.map(({ id, type }) => [id, type]).sort());
  const pieces = useMemo(() => {
    const entries: [string, Item['type']][] = JSON.parse(identity);
    return entries.map(([id, type]) => ({ id, type, title: '', caption: '', seed: 0 }));
  }, [identity]);

  useEffect(() => {
    const session = sessionRef.current;
    function close() {
      if (session.closed) return;
      session.closed = true;
      const active = new Set(notes.getSnapshot().items.filter(i => i.bookId === bookId).map(i => i.id));
      const ids = session.state.placements.filter(p => p.removedAt === null && active.has(p.itemId)
        && !session.counted.has(p.itemId)).map(p => p.itemId);
      if (ids.length) void notes.recordItemSeen(ids).catch(onError);
    }
    window.addEventListener('pagehide', close);
    return () => {
      window.removeEventListener('pagehide', close);
      close();
    };
  }, [bookId, onError]);

  useLayoutEffect(() => {
    const session = sessionRef.current;
    const el = surfaceRef.current!;
    const ids = new Set(pieces.map(p => p.id));
    const initial = session.state.placements.filter(p => p.removedAt === null && ids.has(p.itemId))
      .map(p => ({ id: p.itemId, x: p.x, y: p.y, z: p.z, scale: p.scale, rotation: toRadians(p.rotation) }));
    const engine = createCollagePhysics(size, spread, pieces, initial);
    let baseline = engine.snapshot();
    let pointer: { id: number; item: string; start: Point2D; time: number; dragged: boolean } | null = null;
    let raf = 0;
    let timer = 0;
    const touched = new Set<string>();

    function draw() {
      const frame = engine.snapshot();
      setPoses(frame);
      el.dispatchEvent(new CustomEvent('collage-poses', { bubbles: true, detail: { poses: frame, spread } }));
    }

    function flush() {
      clearTimeout(timer);
      const frame = engine.snapshot();
      if (baseline !== frame || touched.size) {
        const now = Date.now();
        const changes = new Map(frame.filter((p, i) => p !== baseline[i] || touched.has(p.id)).map(p => [p.id, p]));
        const savedPlacements = notes.getSnapshot().collageStates.find(s => s.bookId === bookId)?.placements ?? [];
        session.state = applyPhysicsChanges(session.state, changes, touched, savedPlacements, spread.height / spread.width, now);
        baseline = frame;
        touched.clear();
        session.dirty = true;
      }
      if (!session.dirty) return;
      session.dirty = false;
      void notes.saveCollageState(bookId, session.state).catch(() => {
        session.dirty = true;
        onError();
      });
    }

    function animate() {
      raf = 0;
      const moving = engine.tick(collageConfig.physics.tickMs);
      draw();
      if (moving) raf = requestAnimationFrame(animate);
      else if (!pointer) flush();
    }

    function point(e: MouseEvent) {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
    function down(e: PointerEvent) {
      if (pointer || e.button !== 0) return;
      const start = point(e);
      const item = engine.begin(start, e.timeStamp);
      if (!item) return;
      el.setPointerCapture(e.pointerId);
      pointer = { id: e.pointerId, item, start, time: e.timeStamp, dragged: false };
    }
    function move(e: PointerEvent) {
      if (!pointer || pointer.id !== e.pointerId) return;
      const p = point(e);
      if (Math.hypot(p.x - pointer.start.x, p.y - pointer.start.y) >= config.tapMaxDistancePx) {
        pointer.dragged = true;
        touched.add(pointer.item);
      }
      engine.move(p, e.timeStamp);
      if (pointer.dragged && !raf) raf = requestAnimationFrame(animate);
    }
    function up(e: PointerEvent) {
      if (!pointer || pointer.id !== e.pointerId) return;
      move(e);
      const { item, time, dragged } = pointer;
      pointer = null;
      engine.release(point(e), e.timeStamp);
      if (dragged) {
        draw();
        flush();
      } else if (e.timeStamp - time < config.tapMaxDurationMs) {
        flush();
        session.counted.add(item);
        void notes.recordItemSeen([item], { touchBookId: bookId }).then(() => {
          const saved = notes.getSnapshot().collageStates.find(s => s.bookId === bookId)
            ?.placements.find(p => p.itemId === item && p.removedAt === null);
          session.state = reconcileSavedPlacement(session.state, saved);
        }, () => {
          session.counted.delete(item);
          onError();
        });
        open(item);
      }
    }
    function cancel(e: PointerEvent) {
      if (pointer?.id !== e.pointerId) return;
      pointer = null;
      engine.cancel();
      draw();
      flush();
    }
    function wheel(e: WheelEvent) {
      const id = engine.hitId(point(e));
      if (!id || pointer) return;
      e.preventDefault();
      const direction = -Math.sign(e.deltaY || e.deltaX);
      const pose = engine.snapshot().find(p => p.id === id)!;
      if (e.shiftKey) engine.scaleCard(id, pose.scale + direction * config.wheelScaleStep);
      else engine.rotateCard(id, toRadians(direction * config.wheelRotateStepDeg));
      touched.add(id);
      draw();
      clearTimeout(timer);
      timer = window.setTimeout(flush, config.saveDebounceMs);
    }

    draw();
    flush();
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('lostpointercapture', cancel);
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('pagehide', flush);
    return () => {
      cancelAnimationFrame(raf);
      flush();
      engine.dispose();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('lostpointercapture', cancel);
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('pagehide', flush);
    };
  }, [size, spread, pieces, bookId, open, onError]);
  return { surfaceRef, poses, spread };
}
