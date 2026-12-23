// @vitest-environment jsdom
import { PlayerType } from "@openfront/engine-api/game/GameTypes";
import { PlayerLike } from "@openfront/engine-api/game/ReadViews";
import { GameConfig } from "@openfront/engine-api/Schemas";
import { Config } from "@openfront/engine-lib/configuration/Config";
import { EngineConfig } from "@openfront/engine/configuration/EngineConfig";
import { beforeEach, describe, expect, it } from "vitest";
import { LiveRules } from "../src/LiveRules";
import { PageGameFinder } from "../src/PageGame";

const config = new Config({} as GameConfig, false);
const me = {
  type: () => PlayerType.Human,
  isLobbyCreator: () => false,
  numTilesOwned: () => 5000,
  troops: () => 90_000,
  units: () => [],
} as unknown as PlayerLike;

describe("LiveRules", () => {
  it("follows a balance change made on the site", () => {
    class Rebalanced extends Config {
      override maxTroops(player: PlayerLike) {
        return super.maxTroops(player) * 2;
      }
      override samRange() {
        return 42;
      }
    }
    const rules = new LiveRules(new Rebalanced({} as GameConfig, false), me);
    expect(rules.maxTroops(me)).toBe(config.maxTroops(me) * 2);
    expect(rules.samRange(1)).toBe(42);
    expect(rules.troopCapPerTile(me)).toBeCloseTo(
      new LiveRules(config, me).troopCapPerTile(me) * 2,
    );
  });

  it("falls back to its own copy of a rule the page does not have", () => {
    // The page only has the client rules, which have no combat formula.
    const live = new Config({} as GameConfig, false);
    expect("attackLogic" in live).toBe(false);
    const rules = new LiveRules(live, me);
    expect(rules.attackLogic).toBe(EngineConfig.prototype.attackLogic);
  });
});

describe("PageGameFinder", () => {
  const game = Object.fromEntries(
    ["myPlayer", "config", "units", "owner", "ref", "ticks"].map((n) => [n, 1]),
  );
  const transform = {
    screenToWorldCoordinates: 1,
    worldToScreenCoordinates: 1,
  };
  const uiState = { attackRatio: 0.2, ghostStructure: null };

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("finds nothing on a page without a game", () => {
    expect(new PageGameFinder().find(10_000)).toBeNull();
  });

  it("finds the game after its elements and properties are renamed", () => {
    const host = document.createElement("renamed-panel");
    Object.assign(host, { a: game, b: transform, c: uiState });
    document.body.append(host);
    // Each full page search may find one missing piece, so allow a few.
    const finder = new PageGameFinder();
    for (let now = 10_000; now < 40_000; now += 5000) finder.find(now);
    expect(finder.find(40_000)).toEqual({ game, transform, uiState });
  });

  it("notices when the next game replaces the last", () => {
    const host = document.createElement("build-menu");
    Object.assign(host, { game, transform, uiState });
    document.body.append(host);
    const finder = new PageGameFinder();
    expect(finder.find(0)?.game).toBe(game);
    const next = { ...game };
    Object.assign(host, { game: next });
    expect(finder.find(100)?.game).toBe(next);
  });
});
