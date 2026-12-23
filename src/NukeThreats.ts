import { TileRef } from "@openfront/engine-api/game/GameMap";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  LaunchCandidate,
  pickLaunchSilo,
  siloLastDeparture,
} from "@openfront/engine-lib/game/SiloLaunch";
import { ParabolaUniversalPathFinder } from "@openfront/engine/pathfinding/PathFinder.Parabola";
import type { LiveRules } from "./LiveRules";
import type { PagePlayer, PageUnit, PageView } from "./PageTypes";
import { countInterceptors } from "./SamIntercept";

/**
 * Whether a SAM belongs in the nuke trajectory preview's threat set.
 * Mirrors SAMLauncherExecution: a SAM ignores a nuke whose owner it's
 * friendly with (same team OR allied).
 * Teammates are excluded unconditionally — a strike can break an alliance
 * but never a team relationship, so a teammate's SAM never engages.
 * Allied SAMs are excluded unless the strike would betray that ally — the
 * alliance breaks at launch, so their SAMs will engage the nuke.
 * (Own SAMs never threaten; the caller filters those out first.)
 */
export function samThreatensNukePreview(
  samOwnerSmallId: number,
  teammateSmallIds: ReadonlySet<number>,
  allySmallIds: ReadonlySet<number>,
  betrayedSmallIds: ReadonlySet<number>,
): boolean {
  if (teammateSmallIds.has(samOwnerSmallId)) return false;
  return (
    !allySmallIds.has(samOwnerSmallId) || betrayedSmallIds.has(samOwnerSmallId)
  );
}

// The silo the engine will launch from (PlayerImpl.nukeSpawn).
export function findBestSilo(
  myPlayer: PagePlayer,
  game: PageView,
  target: TileRef,
  nukeType: UnitType,
) {
  const silos = myPlayer.units(UnitType.MissileSilo);
  const candidates: (LaunchCandidate & { silo: (typeof silos)[number] })[] = [];
  for (let i = 0; i < silos.length; i++) {
    const u = silos[i];
    if (!u.isActive() || u.isInCooldown() || u.isUnderConstruction()) {
      continue;
    }
    candidates.push({
      silo: u,
      tile: u.tile(),
      lastDeparture: siloLastDeparture(u.missileTimerQueue()),
    });
  }
  return (
    pickLaunchSilo(
      game,
      candidates,
      target,
      game.ticks(),
      game.config().nukeSpeed(nukeType),
    )?.silo ?? null
  );
}

function samThreatens(
  s: PageUnit,
  myPlayer: PagePlayer,
  teammateIds: ReadonlySet<number>,
  allyIds: ReadonlySet<number>,
  betrayedIds: ReadonlySet<number>,
): boolean {
  if (!s.isActive()) return false;
  const owner = s.owner();
  if (owner === myPlayer) return false;
  return samThreatensNukePreview(
    owner.smallID(),
    teammateIds,
    allyIds,
    betrayedIds,
  );
}

export function collectThreateningSams(
  game: PageView,
  myPlayer: PagePlayer,
  teammateIds: ReadonlySet<number>,
  allyIds: ReadonlySet<number>,
  betrayedIds: ReadonlySet<number>,
): PageUnit[] {
  return game
    .units(UnitType.SAMLauncher)
    .filter((s) =>
      samThreatens(s, myPlayer, teammateIds, allyIds, betrayedIds),
    );
}

export interface NukeShot {
  type: UnitType;
  from: TileRef;
  to: TileRef;
  directionUp: boolean;
}

/** How many missiles these SAMs could fire at the shot if launched now. */
export function countNukeInterceptors(
  game: PageView,
  config: LiveRules,
  sams: readonly PageUnit[],
  shot: NukeShot,
): number {
  if (sams.length === 0) return 0;
  const path = new ParabolaUniversalPathFinder(game, {
    increment: config.nukeSpeed(shot.type),
    directionUp: shot.directionUp,
  }).findPath(shot.from, shot.to);
  if (path === null) throw new Error("no flight path");
  let total = 0;
  for (const sam of sams) {
    if (sam.isUnderConstruction()) continue;
    total += countInterceptors(
      game,
      config,
      {
        tile: sam.tile(),
        range: config.samRange(sam.level()),
        level: sam.level(),
        missileTimerQueue: sam.missileTimerQueue(),
      },
      path,
      game.ticks(),
    );
  }
  return total;
}
