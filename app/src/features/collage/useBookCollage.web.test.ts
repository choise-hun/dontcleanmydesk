import { describe, expect, it } from 'vitest';

import type { CollageState, Placement } from '@/data/notes';
import type { InteractionPose } from '@/desk/preview/collagePhysics';
import { mergeCollageState } from './collageAlgo';
import { applyPhysicsChanges, reconcileSavedPlacement } from './useBookCollage.web';

const NOW = 1_760_000_000_000;

function makePlacement(itemId: string, overrides: Partial<Placement> = {}): Placement {
  return {
    itemId,
    pageSide: 'left',
    x: 0.25,
    y: 0.5,
    z: 1,
    scale: 1,
    rotation: 0,
    placedAt: NOW,
    touchedAt: NOW,
    updatedAt: NOW,
    removedAt: null,
    ...overrides,
  };
}

function makePose(id: string, overrides: Partial<InteractionPose> = {}): InteractionPose {
  return {
    id,
    x: 0.3,
    y: 0.55,
    z: 2,
    scale: 1,
    rotation: 0,
    lift: 0,
    ...overrides,
  };
}

describe('useBookCollage placement state reconciliation', () => {
  it('preserves a newer repository touchedAt when saving collision-driven movement', () => {
    const tappedAt = NOW + 10_000;
    const savedAt = NOW + 20_000;
    const sessionState: CollageState = {
      bookId: 'book-1',
      placements: [makePlacement('tapped'), makePlacement('dragged')],
      lastCycleAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    };

    // Repository has newer touchedAt written by recordItemSeen after tapping 'tapped'
    const repoPlacements: Placement[] = [
      makePlacement('tapped', { touchedAt: tappedAt, updatedAt: tappedAt }),
      makePlacement('dragged'),
    ];
    const repoState: CollageState = {
      bookId: 'book-1',
      placements: repoPlacements,
      lastCycleAt: NOW,
      updatedAt: tappedAt,
      deletedAt: null,
    };

    // Another piece ('dragged') pushes 'tapped' via physics collision; only 'dragged' is in touched
    const changes = new Map<string, InteractionPose>([
      ['tapped', makePose('tapped', { x: 0.35 })],
      ['dragged', makePose('dragged', { x: 0.4 })],
    ]);
    const touched = new Set<string>(['dragged']);

    const next = applyPhysicsChanges(sessionState, changes, touched, repoPlacements, 1, savedAt);
    const merged = mergeCollageState(repoState, { ...next, updatedAt: savedAt }, true);

    const tappedAfter = merged.placements.find(p => p.itemId === 'tapped')!;
    const draggedAfter = merged.placements.find(p => p.itemId === 'dragged')!;
    expect(tappedAfter.x).toBe(0.35);
    expect(tappedAfter.touchedAt).toBe(tappedAt);
    expect(draggedAfter.touchedAt).toBe(savedAt);
  });

  it('reconciles session placement with saved tap timestamp', () => {
    const tappedAt = NOW + 5_000;
    const sessionState: CollageState = {
      bookId: 'book-1',
      placements: [makePlacement('a'), makePlacement('b')],
      lastCycleAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    };

    const reconciled = reconcileSavedPlacement(
      sessionState,
      makePlacement('a', { touchedAt: tappedAt, updatedAt: tappedAt }),
    );

    expect(reconciled.placements[0].touchedAt).toBe(tappedAt);
    expect(reconciled.placements[0].updatedAt).toBe(tappedAt);
    expect(reconciled.placements[1]).toEqual(sessionState.placements[1]);
  });

  it('ignores removed or missing placements during reconciliation', () => {
    const sessionState: CollageState = {
      bookId: 'book-1',
      placements: [makePlacement('a')],
      lastCycleAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    };

    expect(reconcileSavedPlacement(sessionState, undefined)).toBe(sessionState);
    expect(
      reconcileSavedPlacement(
        sessionState,
        makePlacement('a', { touchedAt: NOW + 1_000, removedAt: NOW + 1_000 }),
      ),
    ).toBe(sessionState);
  });
});
