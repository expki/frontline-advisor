import { PlayerType } from "@openfront/engine-api/game/GameTypes";
import { attackSituation, LandFront, playAttack } from "./AttackAdvice";
import type { LiveRules } from "./LiveRules";
import type { PagePlayer } from "./PageTypes";

export interface Rival {
  player: PagePlayer;
  front: LandFront;
}

export interface Target {
  /** smallID of the target, or 0 for empty land. */
  id: number;
  name: string;
  /** Land an attack with the troops sent would take. */
  tiles: number;
  /** Much of their army is out attacking someone. */
  armyAway: boolean;
  underAttack: boolean;
}

/** The share of its troops a rival is expected to attack with. */
const RIVAL_SENDS = 0.75;
/** Losing more of my land than this in one attack is not safe. */
const ACCEPTED_LOSS = 0.1;
/** Attacks under this share of an army do not change much. */
const NOTABLE_SHARE = 0.2;

const sum = (attacks: readonly { troops: number }[]) =>
  attacks.reduce((total, attack) => total + attack.troops, 0);

/**
 * The fewest troops to keep home so that no neighbour could take much land in
 * one attack. Gives the cap when even a full army would not be enough.
 */
export function safeHomeTroops(
  rules: LiveRules,
  me: PagePlayer,
  rivals: readonly Rival[],
): number {
  const maxTroops = rules.maxTroops(me);
  const acceptedTiles = me.numTilesOwned() * ACCEPTED_LOSS;
  let safe = 0;
  for (const { player, front } of rivals) {
    // Tribes only ever send a sliver of their army.
    if (player.type() === PlayerType.Bot) continue;
    const sent = player.troops() * RIVAL_SENDS;
    if (sent < 1) continue;
    const situation = attackSituation(rules, player, me, front);
    const holds = (home: number) =>
      playAttack(
        rules,
        { ...situation, defender: { ...situation.defender!, troops: home } },
        sent,
      ).tiles <= acceptedTiles;

    // Anything that already holds against the others is the least to try.
    if (holds(safe)) continue;
    if (!holds(maxTroops)) return maxTroops;
    let low = safe;
    let high = maxTroops;
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2;
      if (holds(middle)) high = middle;
      else low = middle;
    }
    safe = high;
  }
  return safe;
}

/** Who to attack with this many troops, by the land it takes, best first. */
export function rankTargets(
  rules: LiveRules,
  me: PagePlayer,
  sent: number,
  rivals: readonly Rival[],
  emptyLand: LandFront | null,
): Target[] {
  if (sent < 1) return [];
  const tiles = (player: PagePlayer | null, front: LandFront) =>
    playAttack(rules, attackSituation(rules, me, player, front), sent).tiles;

  const targets = rivals.map(({ player, front }): Target => {
    const away = sum(player.outgoingAttacks());
    const army = Math.max(1, player.troops() + away);
    return {
      id: player.smallID(),
      name: player.displayName(),
      tiles: tiles(player, front),
      armyAway: away / army >= NOTABLE_SHARE,
      underAttack: sum(player.incomingAttacks()) / army >= NOTABLE_SHARE,
    };
  });
  if (emptyLand !== null) {
    targets.push({
      id: 0,
      name: "Empty land",
      tiles: tiles(null, emptyLand),
      armyAway: false,
      underAttack: false,
    });
  }
  return targets.sort((a, b) => b.tiles - a.tiles);
}
