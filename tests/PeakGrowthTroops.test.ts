import { PlayerType } from "@openfront/engine-api/game/GameTypes";
import { PlayerLike } from "@openfront/engine-api/game/ReadViews";
import { GameConfig } from "@openfront/engine-api/Schemas";
import { Config } from "@openfront/engine-lib/configuration/Config";
import { describe, expect, it } from "vitest";
import { LiveRules } from "../src/LiveRules";

const TROOPS_PER_TILE = 16;

function rulesFor(tiles: number) {
  const me = {
    type: () => PlayerType.Human,
    isLobbyCreator: () => false,
    numTilesOwned: () => tiles,
    units: () => [],
  } as unknown as PlayerLike;
  const rules = new LiveRules(new Config({} as GameConfig, false), me);
  return { me, rules, max: rules.maxTroops(me) };
}

type Target = (at: ReturnType<typeof rulesFor>) => number;

/** Ticks until land plus the land that banked troops can buy hits the goal. */
function ticksToGrow(target: Target): number {
  let tiles = 1000;
  let troops = 25_000;
  let ticks = 0;
  while (tiles + troops / TROOPS_PER_TILE < 60_000 && ++ticks < 100_000) {
    const at = rulesFor(tiles);
    troops += at.rules.troopGrowth(troops);
    const spend = Math.max(0, troops - target(at));
    troops -= spend;
    tiles += spend / TROOPS_PER_TILE;
  }
  return ticks;
}

describe("peakGrowthTroops", () => {
  it.each([500, 5000, 500_000])("is where %i tiles grow fastest", (tiles) => {
    const { rules, max } = rulesFor(tiles);
    const peak = rules.peakGrowthTroops(max, 0);
    const best = rules.troopGrowth(peak);
    expect(best).toBeGreaterThan(rules.troopGrowth(peak * 0.9));
    expect(best).toBeGreaterThan(rules.troopGrowth(peak * 1.1));
  });

  it("grows an empire faster than any fixed troop share", () => {
    const ticks = ticksToGrow(({ me, rules, max }) =>
      rules.peakGrowthTroops(max, rules.troopCapPerTile(me) / TROOPS_PER_TILE),
    );
    for (const share of [0.1, 0.2, 0.3, 0.42, 0.6]) {
      expect(ticks).toBeLessThan(ticksToGrow(({ max }) => max * share));
    }
  });
});
