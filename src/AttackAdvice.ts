import { TileRef } from "@openfront/engine-api/game/GameMap";
import { TerrainType, UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  AttackLogicInput,
  AttackLogicResult,
} from "@openfront/engine/configuration/EngineConfig";
import type { LiveRules } from "./LiveRules";
import type { PagePlayer, PageView } from "./PageTypes";

type Defender = AttackLogicInput["defender"];

/** Tiles of one front that cost the same to take. */
interface TileGroup {
  terrain: TerrainType;
  defenderHasDefensePost: boolean;
  falloutRatio: number | null;
  count: number;
}

/** The land of one owner along the player's border. */
export interface LandFront {
  size: number;
  groups: TileGroup[];
}

export interface AttackSituation {
  attacker: AttackLogicInput["attacker"];
  maxTroops: number;
  /** How much one more tile raises maxTroops. */
  capPerTile: number;
  /** null for empty land. */
  defender: Defender;
  front: LandFront;
}

/** Used when the target does not touch the player's border. */
const NO_FRONT: LandFront = {
  size: 1,
  groups: [
    {
      terrain: TerrainType.Plains,
      defenderHasDefensePost: false,
      falloutRatio: null,
      count: 1,
    },
  ],
};

/** Troop levels tried, as steps of 1% of the cap. */
const LEVELS = 100;
/** Slices an attack is played out in, as both armies shrink on the way. */
const ATTACK_SLICES = 8;
const RATIO_STEP = 0.05;
/** The advice always keeps a quarter of the troops home for defense. */
const MAX_ADVISED_RATIO = 0.75;
/** Empty land costs the same per tile at any size, so small attacks do. */
const EMPTY_LAND_RATIO = 0.1;
/** A bigger attack this close to the best pace wins, as it saves clicks. */
const CLOSE_ENOUGH = 0.98;

/** Both sides of the player's land border, by the smallID of the neighbour. */
export interface Borderland {
  /** Their tiles, which the player could attack. */
  theirs: Map<number, LandFront>;
  /** The player's own tiles, which they could attack. */
  mine: Map<number, LandFront>;
}

function addTile(
  game: PageView,
  fronts: Map<number, LandFront>,
  key: number,
  tile: TileRef,
): void {
  let front = fronts.get(key);
  if (front === undefined) {
    front = { size: 0, groups: [] };
    fronts.set(key, front);
  }
  const terrain = game.terrainType(tile);
  const falloutRatio = game.hasFallout(tile)
    ? game.numTilesWithFallout() / game.numLandTiles()
    : null;
  const owner = game.playerBySmallID(game.ownerID(tile));
  const defenderHasDefensePost =
    owner.isPlayer() &&
    game.hasUnitNearby(
      tile,
      game.config().defensePostRange(),
      UnitType.DefensePost,
      owner.id(),
    );

  front.size++;
  const group = front.groups.find(
    (g) =>
      g.terrain === terrain &&
      g.falloutRatio === falloutRatio &&
      g.defenderHasDefensePost === defenderHasDefensePost,
  );
  if (group) {
    group.count++;
  } else {
    front.groups.push({
      terrain,
      falloutRatio,
      defenderHasDefensePost,
      count: 1,
    });
  }
}

export function scanBorderland(
  game: PageView,
  player: PagePlayer,
  borderTiles: Iterable<TileRef>,
): Borderland {
  const myID = player.smallID();
  const seen = new Set<TileRef>();
  const land: Borderland = { theirs: new Map(), mine: new Map() };

  for (const border of borderTiles) {
    const touching = new Set<number>();
    for (const tile of game.neighbors(border)) {
      const ownerID = game.ownerID(tile);
      if (ownerID === myID) continue;
      if (!game.isLand(tile) || game.isImpassable(tile)) continue;
      touching.add(ownerID);
      if (seen.has(tile)) continue;
      seen.add(tile);
      addTile(game, land.theirs, ownerID, tile);
    }
    for (const id of touching) addTile(game, land.mine, id, border);
  }
  return land;
}

/** What attacking the target looks like now. A null target is empty land. */
export function attackSituation(
  config: LiveRules,
  player: PagePlayer,
  target: PagePlayer | null,
  front: LandFront = NO_FRONT,
): AttackSituation {
  return {
    attacker: { type: player.type(), numTiles: player.numTilesOwned() },
    maxTroops: config.maxTroops(player),
    capPerTile: config.troopCapPerTile(player),
    defender: target && {
      type: target.type(),
      numTiles: Math.max(1, target.numTilesOwned()),
      troops: target.troops(),
      isTraitor: target.isTraitor(),
      isDisconnectedTeammate:
        target.isDisconnected() && player.isOnSameTeam(target),
    },
    front,
  };
}

interface AttackResult {
  tiles: number;
  /** Troops lost. Less than sent when the target runs out of land. */
  spent: number;
  ticks: number;
}

/** Plays an attack out with the engine's own per tile formula. */
export function playAttack(
  config: LiveRules,
  { attacker, defender, front }: AttackSituation,
  sent: number,
): AttackResult {
  const averageTile = (
    attackTroops: number,
    foe: Defender,
  ): AttackLogicResult => {
    const sum = {
      attackerTroopLoss: 0,
      defenderTroopLoss: 0,
      tickFraction: 0,
    };
    for (const { count, ...tile } of front.groups) {
      const result = config.attackLogic({
        ...tile,
        attackTroops,
        attacker,
        defender: foe,
        borderSize: front.size,
      });
      const share = count / front.size;
      sum.attackerTroopLoss += result.attackerTroopLoss * share;
      sum.defenderTroopLoss += result.defenderTroopLoss * share;
      sum.tickFraction += result.tickFraction * share;
    }
    return sum;
  };

  // Empty land costs the same from the first tile to the last.
  if (defender === null) {
    const tile = averageTile(sent, null);
    const tiles = sent / tile.attackerTroopLoss;
    return { tiles, spent: sent, ticks: tiles * tile.tickFraction };
  }

  const foe = { ...defender };
  const result = { tiles: 0, spent: 0, ticks: 0 };
  const slice = sent / ATTACK_SLICES;
  for (let i = 0; i < ATTACK_SLICES && foe.numTiles >= 1; i++) {
    const tile = averageTile(sent - result.spent, foe);
    const tiles = Math.min(slice / tile.attackerTroopLoss, foe.numTiles);
    result.tiles += tiles;
    result.spent += tiles * tile.attackerTroopLoss;
    result.ticks += tiles * tile.tickFraction;
    foe.numTiles -= tiles;
    foe.troops = Math.max(0, foe.troops - tiles * tile.defenderTroopLoss);
  }
  return result;
}

/** How much the cap rises per troop spent, as far as the front allows. */
function capPerTroop(
  config: LiveRules,
  situation: AttackSituation,
  ratio: number,
): number {
  const { maxTroops, capPerTile } = situation;
  const peak = config.peakGrowthTroops(maxTroops, 0);
  const { tiles, spent, ticks } = playAttack(config, situation, peak * ratio);
  const spendable = spent / ticks / config.troopGrowth(peak);
  return (tiles / spent) * Math.min(1, spendable) * capPerTile;
}

/**
 * Time to grow from 0 to each troop level. Levels above the peak count as
 * slower than they are, since those troops would grow the empire more as land.
 * A small attack then pays best exactly at config.peakGrowthTroops.
 */
function regrowTimes(
  config: LiveRules,
  maxTroops: number,
  capGain: number,
): number[] {
  const times = [0];
  for (let level = 1; level < LEVELS; level++) {
    const share = (level - 0.5) / LEVELS;
    const growth =
      config.troopGrowth(share * maxTroops) *
      Math.exp(capGain * (share + Math.log(1 - share)));
    times.push(times[level - 1] + maxTroops / LEVELS / growth);
  }
  return times;
}

/** The troop level where attacks of this ratio take land at the best pace. */
function bestLevel(
  config: LiveRules,
  situation: AttackSituation,
  ratio: number,
  times: readonly number[],
  step: number,
): { level: number; pace: number; oversized: boolean } {
  const best = { level: 0, pace: 0, oversized: false };
  for (let level = step; level < LEVELS; level += step) {
    const troops = (level / LEVELS) * situation.maxTroops;
    const { tiles, spent } = playAttack(config, situation, troops * ratio);
    const after = Math.max(0, level - (spent / situation.maxTroops) * LEVELS);
    const below = Math.floor(after);
    const timeAfter =
      below >= level
        ? times[level]
        : times[below] + (after - below) * (times[below + 1] - times[below]);
    const pace = tiles / (times[level] - timeAfter);
    if (pace > best.pace) {
      best.level = level;
      best.pace = pace;
      best.oversized = spent < troops * ratio * 0.99;
    }
  }
  return best;
}

/** Land that costs no troops leaves nothing to weigh up. */
function isFree(situation: AttackSituation): boolean {
  return situation.defender?.isDisconnectedTeammate ?? false;
}

/** The troop count to attack at with this ratio, or null if any will do. */
export function attackAtTroops(
  config: LiveRules,
  situation: AttackSituation,
  ratio: number,
): number | null {
  if (isFree(situation)) return null;
  const { maxTroops } = situation;
  const gain = capPerTroop(config, situation, ratio);
  const times = regrowTimes(config, maxTroops, gain);
  const { level } = bestLevel(config, situation, ratio, times, 1);
  return (level / LEVELS) * maxTroops;
}

/** The attack ratio that takes land fastest, or null if any will do. */
export function bestAttackRatio(
  config: LiveRules,
  situation: AttackSituation,
): number | null {
  if (isFree(situation)) return null;
  if (situation.defender === null) return EMPTY_LAND_RATIO;
  let best = 0.3;
  // The gain depends on the attack size, so settle it with a second pass.
  for (let pass = 0; pass < 2; pass++) {
    const gain = capPerTroop(config, situation, best);
    const times = regrowTimes(config, situation.maxTroops, gain);
    const tried: { ratio: number; pace: number; oversized: boolean }[] = [];
    for (let i = 1; i * RATIO_STEP < MAX_ADVISED_RATIO + 0.001; i++) {
      const ratio = i * RATIO_STEP;
      tried.push({
        ratio,
        ...bestLevel(config, situation, ratio, times, 2),
      });
    }
    const top = Math.max(...tried.map((t) => t.pace));
    const close = tried.filter((t) => t.pace >= top * CLOSE_ENOUGH);
    // Past the target's last tile a bigger attack only empties the home.
    const pick = close.filter((t) => !t.oversized).pop() ?? close[0];
    if (pick === undefined) return null;
    best = pick.ratio;
  }
  return best;
}
