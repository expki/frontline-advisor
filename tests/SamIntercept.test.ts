import { TileRef } from "@openfront/engine-api/game/GameMap";
import {
  PlayerInfo,
  PlayerType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { NukeExecution } from "@openfront/engine/execution/NukeExecution";
import { SAMLauncherExecution } from "@openfront/engine/execution/SAMLauncherExecution";
import { Game, Player, Unit } from "@openfront/engine/game/Game";
import { ParabolaUniversalPathFinder } from "@openfront/engine/pathfinding/PathFinder.Parabola";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setup } from "../openfront/tests/util/Setup";
import { TestConfig } from "../openfront/tests/util/TestConfig";
import { executeTicks } from "../openfront/tests/util/utils";
import { countInterceptors } from "../src/SamIntercept";

// Small enough ranges for the 200 tile map to hold hits, misses and nukes
// that cross a SAM's range while they can't be targeted.
class SmallRanges extends TestConfig {
  override samRange(level: number): number {
    return 25 + level * 5;
  }
  override nukeSpeed(): number {
    return 10;
  }
  override defaultNukeTargetableRange(): number {
    return 50;
  }
}

let game: Game;
let attacker: Player;
let defender: Player;

beforeEach(async () => {
  game = await setup(
    "big_plains",
    { infiniteGold: true, instantBuild: true },
    [
      new PlayerInfo("attacker", PlayerType.Human, null, "attacker"),
      new PlayerInfo("defender", PlayerType.Human, null, "defender"),
    ],
    undefined,
    SmallRanges,
  );
  attacker = game.player("attacker");
  defender = game.player("defender");
  // Someone has to own land for the players to stay in the game.
  attacker.conquer(game.ref(0, 0));
  defender.conquer(game.ref(199, 199));
});

function addSam(tile: TileRef, level: number): Unit {
  const sam = defender.buildUnit(UnitType.SAMLauncher, tile, {});
  sam.placeAtLevel(level);
  game.addExecution(new SAMLauncherExecution(defender, null, sam));
  return sam;
}

function predict(sam: Unit, src: TileRef, dst: TileRef): number {
  const config = game.config();
  return countInterceptors(
    game,
    config,
    {
      tile: sam.tile(),
      range: config.samRange(sam.level()),
      level: sam.level(),
      missileTimerQueue: sam.missileTimerQueue(),
    },
    new ParabolaUniversalPathFinder(game, {
      increment: config.nukeSpeed(UnitType.AtomBomb),
      directionUp: true,
    }).findPath(src, dst)!,
    game.ticks(),
  );
}

/** Launches this many nukes at once and returns how many the SAM fired at. */
function launch(sam: Unit, nukes: number, src: TileRef, dst: TileRef): number {
  const fired = vi.spyOn(sam, "launch");
  const launches = Array.from(
    { length: nukes },
    () =>
      new NukeExecution(
        UnitType.AtomBomb,
        attacker,
        dst,
        src,
        -1,
        0,
        true,
        true,
      ),
  );
  game.addExecution(...launches);
  for (let i = 0; i < 80 && launches.some((l) => l.isActive()); i++) {
    executeTicks(game, 1);
  }
  return fired.mock.calls.length;
}

describe("countInterceptors", () => {
  it("matches what SAMs do to real nukes", () => {
    const random = new PseudoRandom(7);
    const tile = () => game.ref(random.nextInt(0, 200), random.nextInt(0, 200));
    const seen = { hit: 0, miss: 0 };
    for (let i = 0; i < 300; i++) {
      const [src, dst] = [tile(), tile()];
      const sam = addSam(tile(), random.nextInt(1, 4));
      executeTicks(game, 2);
      const expected = predict(sam, src, dst);
      const hits = launch(sam, 5, src, dst);
      expect({ i, hits }).toEqual({ i, hits: expected });
      seen[hits > 0 ? "hit" : "miss"]++;
      if (sam.isActive()) sam.delete(false);
      executeTicks(game, 2);
    }
    expect(seen.hit).toBeGreaterThan(30);
    expect(seen.miss).toBeGreaterThan(30);
  });

  it("only counts missiles that reload before the nuke is out of reach", () => {
    const [src, dst] = [game.ref(0, 100), game.ref(199, 100)];
    const sam = addSam(game.ref(190, 100), 2);
    executeTicks(game, 2);
    expect(predict(sam, src, dst)).toBe(2);
    sam.launch();
    expect(predict(sam, src, dst)).toBe(1);
    sam.launch();
    expect(predict(sam, src, dst)).toBe(0);
    executeTicks(game, game.config().SAMCooldown() - 5);
    expect(predict(sam, src, dst)).toBe(2);
  });
});
