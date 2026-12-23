import { PlayerLike } from "@openfront/engine-api/game/ReadViews";
import { GameConfig } from "@openfront/engine-api/Schemas";
import { Config } from "@openfront/engine-lib/configuration/Config";
import { EngineConfig } from "@openfront/engine/configuration/EngineConfig";

/** Rules the running game may know better than this build of the add-on. */
const LIVE_RULES = [
  "maxTroops",
  "troopIncreaseRate",
  "attackLogic",
  "defensePostRange",
  "samRange",
  "SAMCooldown",
  "defaultSamMissileSpeed",
  "defaultNukeTargetableRange",
  "nukeSpeed",
  "nukeMagnitudes",
  "nukeAllianceBreakThreshold",
] as const;

const LEVELS = 100;

/**
 * The game's rules, read from the running game wherever it has them. A balance
 * change on the site then reaches the add-on without an update. The copy built
 * into the add-on only fills in what the page does not expose.
 */
export class LiveRules extends EngineConfig {
  constructor(
    private readonly live: Config,
    private readonly me: PlayerLike,
  ) {
    super(live.gameConfig?.() ?? ({} as GameConfig), false);
    const page = live as unknown as Record<string, unknown>;
    for (const name of LIVE_RULES) {
      const rule = page[name];
      if (typeof rule === "function") {
        Object.defineProperty(this, name, { value: rule.bind(live) });
      }
    }
  }

  /** Me, but with some of my numbers replaced. */
  private meWith(changes: Partial<PlayerLike>): PlayerLike {
    return Object.assign(Object.create(this.me) as PlayerLike, changes);
  }

  /** Troops I would gain per tick with this many troops. */
  troopGrowth(troops: number): number {
    return this.troopIncreaseRate(this.meWith({ troops: () => troops }));
  }

  /** How much one more tile raises maxTroops. */
  troopCapPerTile(player: PlayerLike): number {
    const tiles = player.numTilesOwned();
    const bigger = this.meWith({ numTilesOwned: () => tiles + 1 });
    return Math.max(0, this.maxTroops(bigger) - this.maxTroops(player));
  }

  /**
   * The troop count to hover around for the fastest long run growth.
   * capPerTroop is how much the cap rises per troop spent on land. Above 0,
   * troops past the peak would grow the empire more as land.
   */
  peakGrowthTroops(maxTroops: number, capPerTroop: number): number {
    let best = 1 / LEVELS;
    let bestGrowth = -Infinity;
    for (let level = 1; level < LEVELS; level++) {
      const share = level / LEVELS;
      const growth =
        this.troopGrowth(share * maxTroops) *
        Math.exp(capPerTroop * (share + Math.log(1 - share)));
      if (growth > bestGrowth) {
        best = share;
        bestGrowth = growth;
      }
    }
    return best * maxTroops;
  }
}
