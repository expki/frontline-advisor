import { PlayerType, TerrainType } from "@openfront/engine-api/game/GameTypes";
import { GameConfig } from "@openfront/engine-api/Schemas";
import { Config } from "@openfront/engine-lib/configuration/Config";
import { describe, expect, it } from "vitest";
import { LiveRules } from "../src/LiveRules";
import { rankTargets, Rival, safeHomeTroops } from "../src/Neighbours";
import type { PagePlayer } from "../src/PageTypes";

const player = (
  id: number,
  tiles: number,
  troops: number,
  o: { type?: PlayerType; away?: number; incoming?: number } = {},
) =>
  ({
    smallID: () => id,
    displayName: () => `p${id}`,
    type: () => o.type ?? PlayerType.Human,
    isLobbyCreator: () => false,
    numTilesOwned: () => tiles,
    troops: () => troops,
    units: () => [],
    isTraitor: () => false,
    isDisconnected: () => false,
    isOnSameTeam: () => false,
    outgoingAttacks: () => [{ troops: o.away ?? 0 }],
    incomingAttacks: () => [{ troops: o.incoming ?? 0 }],
  }) as unknown as PagePlayer;

const front = (post = false) => ({
  size: 200,
  groups: [
    {
      terrain: TerrainType.Plains,
      defenderHasDefensePost: post,
      falloutRatio: null,
      count: 200,
    },
  ],
});

const me = player(1, 10_000, 200_000);
const rules = new LiveRules(new Config({} as GameConfig, false), me);
const max = rules.maxTroops(me);
const rival = (p: PagePlayer, post = false): Rival => ({
  player: p,
  front: front(post),
});

describe("safeHomeTroops", () => {
  const safe = (...rivals: Rival[]) => safeHomeTroops(rules, me, rivals);

  it("is nothing without dangerous neighbours", () => {
    expect(safe()).toBe(0);
    expect(safe(rival(player(2, 10_000, 500)))).toBe(0);
    const tribe = player(2, 10_000, 150_000, { type: PlayerType.Bot });
    expect(safe(rival(tribe))).toBe(0);
  });

  it("rises with the neighbour's army", () => {
    const weak = safe(rival(player(2, 10_000, 60_000)));
    const strong = safe(rival(player(2, 10_000, 120_000)));
    expect(weak).toBeGreaterThan(0);
    expect(strong).toBeGreaterThan(weak);
  });

  it("is set by the most dangerous neighbour, in any order", () => {
    const a = rival(player(2, 10_000, 60_000));
    const b = rival(player(3, 10_000, 120_000));
    expect(safe(a, b)).toBeCloseTo(safe(b), -3);
    expect(safe(b, a)).toBeCloseTo(safe(b), -3);
  });

  it("is lower behind defense posts", () => {
    const foe = player(2, 10_000, 120_000);
    expect(safe(rival(foe, true))).toBeLessThan(safe(rival(foe)));
  });

  it("is the cap when nothing would be enough", () => {
    expect(safe(rival(player(2, 500_000, 20_000_000)))).toBe(max);
  });
});

describe("rankTargets", () => {
  it("puts the neighbour who loses most land first", () => {
    const ranked = rankTargets(
      rules,
      me,
      50_000,
      [
        rival(player(2, 10_000, 300_000)),
        rival(player(3, 10_000, 30_000)),
        rival(player(4, 10_000, 30_000), true),
      ],
      front(),
    );
    expect(ranked.map((t) => t.id)).toEqual([0, 3, 2, 4]);
  });

  it("does not promise more land than the target has", () => {
    const tiny = rival(player(2, 40, 100));
    const [target] = rankTargets(rules, me, 50_000, [tiny], null);
    expect(target.tiles).toBeCloseTo(40);
  });

  it("flags openings", () => {
    const open = player(2, 9000, 50_000, { away: 50_000, incoming: 40_000 });
    const calm = player(3, 9000, 50_000, { away: 500 });
    const ranked = rankTargets(
      rules,
      me,
      5000,
      [open, calm].map((p) => rival(p)),
      null,
    );
    const flags = Object.fromEntries(
      ranked.map((t) => [t.id, [t.armyAway, t.underAttack]]),
    );
    expect(flags).toEqual({ 2: [true, true], 3: [false, false] });
  });
});
