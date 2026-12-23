import { PlayerType, TerrainType } from "@openfront/engine-api/game/GameTypes";
import { PlayerLike } from "@openfront/engine-api/game/ReadViews";
import { GameConfig } from "@openfront/engine-api/Schemas";
import { Config } from "@openfront/engine-lib/configuration/Config";
import { describe, expect, it } from "vitest";
import {
  attackAtTroops,
  AttackSituation,
  bestAttackRatio,
  scanBorderland,
} from "../src/AttackAdvice";
import { LiveRules } from "../src/LiveRules";
import type { PagePlayer, PageView } from "../src/PageTypes";

const TILES = 20_000;

const me = (tiles: number) =>
  ({
    type: () => PlayerType.Human,
    isLobbyCreator: () => false,
    numTilesOwned: () => tiles,
    units: () => [],
  }) as unknown as PlayerLike;

const rulesFor = (tiles: number) =>
  new LiveRules(new Config({} as GameConfig, false), me(tiles));
const config = rulesFor(TILES);
const max = config.maxTroops(me(TILES));

const against = (
  defender: { troops: number; numTiles: number; type?: PlayerType } | null,
  o: { tiles?: number; front?: number; post?: boolean } = {},
): AttackSituation => {
  const tiles = o.tiles ?? TILES;
  const size = o.front ?? 400;
  return {
    attacker: { type: PlayerType.Human, numTiles: tiles },
    maxTroops: config.maxTroops(me(tiles)),
    capPerTile: config.troopCapPerTile(me(tiles)),
    defender: defender && {
      type: PlayerType.Human,
      isTraitor: false,
      isDisconnectedTeammate: false,
      ...defender,
    },
    front: {
      size,
      groups: [
        {
          terrain: TerrainType.Plains,
          defenderHasDefensePost: o.post ?? false,
          falloutRatio: null,
          count: size,
        },
      ],
    },
  };
};

const share = (situation: AttackSituation, ratio: number) =>
  attackAtTroops(rulesFor(situation.attacker.numTiles), situation, ratio)! /
  situation.maxTroops;

describe("attackAtTroops", () => {
  it("agrees with peakGrowthTroops for small attacks on empty land", () => {
    const peak = config.peakGrowthTroops(
      max,
      config.troopCapPerTile(me(TILES)) / 16,
    );
    expect(share(against(null, { front: 5000 }), 0.05)).toBeCloseTo(
      peak / max / 0.975,
      1,
    );
  });

  it("rises with the attack ratio on empty land", () => {
    const land = against(null);
    expect(share(land, 0.5)).toBeGreaterThan(share(land, 0.2));
    expect(share(land, 1)).toBeGreaterThan(share(land, 0.5));
  });

  it("is lower for a small empire, where land raises the cap most", () => {
    expect(share(against(null, { tiles: 1000 }), 0.2)).toBeLessThan(
      share(against(null, { tiles: 200_000 }), 0.2),
    );
  });

  it("is higher against an equal player than on empty land", () => {
    const equal = against({ troops: max * 0.4, numTiles: TILES });
    expect(share(equal, 0.5)).toBeGreaterThan(share(against(null), 0.5));
  });

  it("has no answer for land that costs nothing", () => {
    const free = against({ troops: 1000, numTiles: 100 });
    free.defender!.isDisconnectedTeammate = true;
    expect(attackAtTroops(config, free, 0.2)).toBeNull();
    expect(bestAttackRatio(config, free)).toBeNull();
  });
});

describe("bestAttackRatio", () => {
  it("is 10% on empty land, whatever the size of the empire", () => {
    for (const tiles of [100, 5000, 200_000]) {
      const land = against(null, { tiles });
      expect(bestAttackRatio(rulesFor(tiles), land)).toBe(0.1);
    }
  });

  it("is bigger against an equal player than on empty land", () => {
    const equal = against({ troops: max * 0.4, numTiles: TILES });
    expect(bestAttackRatio(config, equal)!).toBeGreaterThan(
      bestAttackRatio(config, against(null))!,
    );
  });

  it("does not send far more than a tiny target needs", () => {
    const tiny = against({
      troops: 3000,
      numTiles: 50,
      type: PlayerType.Bot,
    });
    expect(bestAttackRatio(config, tiny)!).toBeLessThanOrEqual(0.1);
  });

  it("never advises emptying the home", () => {
    for (const troops of [0.05, 0.2, 0.4, 1, 3]) {
      const foe = against({ troops: max * troops, numTiles: TILES });
      expect(bestAttackRatio(config, foe)!).toBeLessThanOrEqual(0.76);
    }
  });
});

it("scanBorderland counts each land tile once under its owner", () => {
  // Tile 0 is mine, 1 and 2 are empty, 3 is water, 4 is a foe's.
  const owners = [1, 0, 0, 0, 2];
  const game = {
    config: () => config,
    neighbors: () => [1, 2, 3, 4],
    ownerID: (t: number) => owners[t],
    isLand: (t: number) => t !== 3,
    isImpassable: () => false,
    terrainType: (t: number) =>
      t === 2 ? TerrainType.Mountain : TerrainType.Plains,
    hasFallout: () => false,
    hasUnitNearby: () => true,
    playerBySmallID: (id: number) => ({
      isPlayer: () => id !== 0,
      id: () => `p${id}`,
    }),
  } as unknown as PageView;

  const { theirs: fronts, mine } = scanBorderland(
    game,
    { smallID: () => 1 } as PagePlayer,
    [0],
  );
  expect(fronts.get(0)?.size).toBe(2);
  expect(fronts.get(0)?.groups).toHaveLength(2);
  expect(fronts.get(2)?.size).toBe(1);
  expect(fronts.get(2)?.groups[0].defenderHasDefensePost).toBe(true);
  // My one border tile faces both the empty land and the foe.
  expect(mine.get(0)?.size).toBe(1);
  expect(mine.get(2)?.size).toBe(1);
});
