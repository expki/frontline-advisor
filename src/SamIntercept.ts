// Whether a SAM can stop a nuke that has yet to launch. It replays the
// rules of the game's SAMLauncherExecution. tests/SamIntercept.test.ts checks
// the two against each other.

import { GameMap, TileRef } from "@openfront/engine-api/game/GameMap";
import { Tick } from "@openfront/engine-api/game/GameTypes";

export interface SamRules {
  SAMCooldown(): number;
  defaultSamMissileSpeed(): number;
  defaultNukeTargetableRange(): number;
}

export interface SamBattery {
  tile: TileRef;
  range: number;
  /** How many missiles the SAM holds when fully loaded. */
  level: number;
  /** The tick each reloading missile was fired. */
  missileTimerQueue: readonly Tick[];
}

/**
 * The last moment this SAM can fire and still hit a nuke flying this path, in
 * ticks after the nuke leaves. null if it can never hit it.
 */
function lastFiringTick(
  map: GameMap,
  rules: SamRules,
  sam: SamBattery,
  path: readonly TileRef[],
): number | null {
  const src = path[0];
  const dst = path[path.length - 1];
  const rangeSq = sam.range ** 2;
  const exposedSq = rules.defaultNukeTargetableRange() ** 2;
  const coversTarget = map.euclideanDistSquared(sam.tile, dst) <= rangeSq;

  // Later tiles do not always mean later shots, so keep the latest of all.
  let last: number | null = null;
  for (let i = 0; i <= path.length - 2; i++) {
    const tile = path[i];
    const canHit =
      (coversTarget && i === path.length - 2) ||
      (map.euclideanDistSquared(sam.tile, tile) <= rangeSq &&
        (map.euclideanDistSquared(tile, dst) < exposedSq ||
          map.euclideanDistSquared(tile, src) < exposedSq));
    if (!canHit) continue;
    const flight = Math.ceil(
      map.manhattanDist(sam.tile, tile) / rules.defaultSamMissileSpeed(),
    );
    if (i >= flight) last = Math.max(last ?? 0, i - flight);
  }
  return last;
}

/**
 * How many missiles the SAM could fire at a nuke launched now along this path.
 * Counts missiles that finish reloading in time. Each one stops one nuke.
 */
export function countInterceptors(
  map: GameMap,
  rules: SamRules,
  sam: SamBattery,
  path: readonly TileRef[],
  now: Tick,
): number {
  if (path.length < 2) return 0;
  const last = lastFiringTick(map, rules, sam, path);
  if (last === null) return 0;
  const reloading = sam.missileTimerQueue.filter(
    (firedAt) => firedAt + rules.SAMCooldown() > now + last,
  ).length;
  return Math.max(0, sam.level - reloading);
}
