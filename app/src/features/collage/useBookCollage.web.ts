import { useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';

import { hashString, seededRng } from '@/core/random';
import { notes, type CollageState, type Item, type Placement } from '@/data/notes';
import { collageConfig, getDensity, getSpread, toSpreadPoint, type CanvasSize, type Point2D, type Spread } from '@/desk/preview/collageLayout';
import { createCollagePhysics, type InteractionPose } from '@/desk/preview/collagePhysics';
import { collageAlgoConfig as config, openBookCollage, pageSide, placeNewItemOnTop, spillBookCollage, toDegrees, toRadians } from './collageAlgo';

export interface BookSceneHandle {
  placeItem: (item: Item, point?: Point2D) => Promise<void>;
  dropPoint: (client: Point2D) => Point2D | null;
}

export interface BookSceneProps {
  bookId: string;
  size: CanvasSize;
  items: Item[];
  open: (id: string) => void;
  openQuick: () => void;
  onError: () => void;
  sceneRef: Ref<BookSceneHandle>;
  // WP-5: filterActive?: boolean suppresses saves; intruder?: CollagePiece | null is transient.
}

export function spreadCorners(spread: Spread): Point2D[] {
  const left = Math.max(0, spread.cx - spread.width / 2);
  const right = spread.cx + spread.width / 2;
  const top = spread.cy - spread.height / 2;
  const bottom = spread.cy + spread.height / 2;
  return [{ x: left, y: top }, { x: right, y: top }, { x: left, y: bottom }, { x: right, y: bottom }];
}

export interface SpillMotion {
  startedAt: number;
  entered: ReadonlySet<string>;
  exited: readonly InteractionPose[];
  shook: boolean;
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

export function useBookCollage({ bookId, size, items, open, openQuick, onError, sceneRef }: BookSceneProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const spread = useMemo(() => getSpread(size), [size]);
  const [initialSession] = useState(() => {
    const before = notes.getSnapshot().collageStates.find(s => s.bookId === bookId) ?? null;
    const state = openBookCollage(bookId, items, before, size, Date.now());
    return { state, dirty: state !== before, counted: new Set<string>(), closed: false, saveVersion: 0, lastSpill: -Infinity };
  });
  const sessionRef = useRef({ ...initialSession });
  const flushRef = useRef<(() => void) | null>(null);
  const lastEmptyTap = useRef<{ point: Point2D; time: number } | null>(null);
  const [poses, setPoses] = useState<readonly InteractionPose[]>([]);
  const [motion, setMotion] = useState<SpillMotion | null>(null);
  const [placementRevision, setPlacementRevision] = useState(0);
  // Content edits and seen-count refreshes must not reset the running physics engine.
  const identity = JSON.stringify(items.map(({ id, type }) => [id, type]).sort());
  const pieces = useMemo(() => {
    const entries: [string, Item['type']][] = JSON.parse(identity);
    return entries.map(([id, type]) => ({ id, type, title: '', caption: '', seed: 0 }));
  }, [identity]);

  const save = useCallback(async () => {
    const session = sessionRef.current;
    if (!session.dirty) return;
    session.dirty = false;
    const version = ++session.saveVersion;
    try {
      await notes.saveCollageState(bookId, session.state);
    } catch {
      if (version !== session.saveVersion) return;
      session.dirty = true;
      if (!session.closed) onError();
    }
  }, [bookId, onError]);

  useImperativeHandle(sceneRef, () => ({
    async placeItem(item, point) {
      if (item.bookId !== bookId) return;
      flushRef.current?.();
      const session = sessionRef.current;
      const stored = notes.getSnapshot().collageStates.find(s => s.bookId === bookId);
      const state = session.closed && stored && !session.dirty ? stored : session.state;
      const target = getDensity(size, 0).target;
      session.state = placeNewItemOnTop(state, item.id, size, target, Date.now(), seededRng(hashString(item.id)), point);
      session.dirty = true;
      const saved = save();
      if (!session.closed) setPlacementRevision(revision => revision + 1);
      await saved;
    },
    dropPoint(client) {
      const rect = surfaceRef.current?.getBoundingClientRect();
      if (!rect || client.x < rect.left || client.x > rect.right || client.y < rect.top || client.y > rect.bottom) return null;
      return toSpreadPoint(spread, { x: client.x - rect.left, y: client.y - rect.top });
    },
  }), [bookId, save, size, spread]);

  useLayoutEffect(() => {
    const session = sessionRef.current;
    session.closed = false;
    function close() {
      if (session.closed) return;
      session.closed = true;
      const active = new Set(notes.getSnapshot().items.filter(i => i.bookId === bookId).map(i => i.id));
      const ids = session.state.placements.filter(p => p.removedAt === null && active.has(p.itemId)
        && !session.counted.has(p.itemId)).map(p => p.itemId);
      if (!ids.length) return;
      for (const id of ids) session.counted.add(id);
      void notes.recordItemSeen(ids).catch(() => {
        for (const id of ids) session.counted.delete(id);
        if (!session.closed) onError();
      });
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
    const currentPoses = () => session.state.placements.filter(p => p.removedAt === null && ids.has(p.itemId))
      .map(p => ({ id: p.itemId, x: p.x, y: p.y, z: p.z, scale: p.scale, rotation: toRadians(p.rotation) }));
    const engine = createCollagePhysics(size, spread, pieces, currentPoses());
    let baseline = engine.snapshot();
    let pointer: { id: number; item: string | null; corner: boolean; start: Point2D; time: number; dragged: boolean } | null = null;
    const corners = spreadCorners(spread);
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
      void save();
    }

    function spill() {
      const startedAt = performance.now();
      if (startedAt - session.lastSpill < config.cooldownMs) return;
      session.lastSpill = startedAt;
      lastEmptyTap.current = null;
      flush();
      const now = Date.now();
      const { items } = notes.getSnapshot();
      const result = spillBookCollage(session.state, items.filter(item => ids.has(item.id)), size, now,
        seededRng(hashString(`${bookId}:${now}:${startedAt}`)));
      const exitedIds = new Set(result.exited.map(p => p.itemId));
      setMotion({
        startedAt,
        entered: new Set(result.entered.map(p => p.itemId)),
        exited: engine.snapshot().filter(p => exitedIds.has(p.id)),
        shook: result.shook,
      });
      if (result.shook) return;
      cancelAnimationFrame(raf);
      raf = 0;
      session.state = result.nextState;
      session.dirty = true;
      engine.syncCards(currentPoses());
      baseline = engine.snapshot();
      draw();
      void save();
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
      if (item) lastEmptyTap.current = null;
      const corner = !item && corners.some((c, index) => {
        const dx = (start.x - c.x) * (index % 2 === 0 ? 1 : -1);
        const dy = (start.y - c.y) * (index < 2 ? 1 : -1);
        return dx >= 0 && dx <= config.cornerAreaPx && dy >= 0 && dy <= config.cornerAreaPx;
      });
      el.setPointerCapture(e.pointerId);
      pointer = { id: e.pointerId, item, corner, start, time: e.timeStamp, dragged: false };
    }
    function move(e: PointerEvent) {
      if (!pointer || pointer.id !== e.pointerId) return;
      const p = point(e);
      if (Math.hypot(p.x - pointer.start.x, p.y - pointer.start.y) >= config.tapMaxDistancePx) {
        pointer.dragged = true;
        lastEmptyTap.current = null;
        if (pointer.item) touched.add(pointer.item);
      }
      if (!pointer.item) {
        if (pointer.corner && Math.hypot(p.x - pointer.start.x, p.y - pointer.start.y) >= config.cornerPullThresholdPx) {
          pointer.corner = false;
          spill();
        }
        return;
      }
      engine.move(p, e.timeStamp);
      if (pointer.dragged && !raf) raf = requestAnimationFrame(animate);
    }
    function up(e: PointerEvent) {
      if (!pointer || pointer.id !== e.pointerId) return;
      move(e);
      const { item, time, dragged } = pointer;
      pointer = null;
      if (!item) {
        if (dragged || e.timeStamp - time >= config.tapMaxDurationMs) {
          lastEmptyTap.current = null;
          return;
        }
        const previous = lastEmptyTap.current;
        const at = point(e);
        if (previous && e.timeStamp - previous.time <= config.doubleTapMaxMs
          && Math.hypot(at.x - previous.point.x, at.y - previous.point.y) < config.tapMaxDistancePx) {
          lastEmptyTap.current = null;
          openQuick();
        } else {
          lastEmptyTap.current = { time: e.timeStamp, point: at };
        }
        return;
      }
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
      lastEmptyTap.current = null;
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

    function keydown(e: KeyboardEvent) {
      if (!e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.key.toLowerCase() !== 's') return;
      e.preventDefault();
      if (!e.repeat && !pointer) spill();
    }

    draw();
    flush();
    flushRef.current = flush;
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('lostpointercapture', cancel);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('keydown', keydown);
    window.addEventListener('pagehide', flush);
    return () => {
      cancelAnimationFrame(raf);
      flush();
      flushRef.current = null;
      engine.dispose();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('lostpointercapture', cancel);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('keydown', keydown);
      window.removeEventListener('pagehide', flush);
    };
  }, [size, spread, pieces, bookId, open, openQuick, onError, save, placementRevision]);
  return { surfaceRef, poses, spread, motion };
}
