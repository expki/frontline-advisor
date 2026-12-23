import { TileRef } from "@openfront/engine-api/game/GameMap";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { listNukeBreakAlliance } from "@openfront/engine-lib/execution/NukeAlliance";
import {
  attackAtTroops,
  attackSituation,
  bestAttackRatio,
  Borderland,
  LandFront,
  scanBorderland,
} from "./AttackAdvice";
import { LiveRules } from "./LiveRules";
import { rankTargets, Rival, safeHomeTroops, Target } from "./Neighbours";
import {
  collectThreateningSams,
  countNukeInterceptors,
  findBestSilo,
} from "./NukeThreats";
import type { PageGame } from "./PageGame";
import type { PagePlayer } from "./PageTypes";

export interface AttackAdvice {
  /** smallID of the target, or 0 for empty land. */
  targetID: number;
  targetName: string;
  ratio: number;
  attackAt: number;
  maxTroops: number;
  bestRatio: number;
}

const REFRESH_MS = 1000;
const NO_LAND: Borderland = { theirs: new Map(), mine: new Map() };

/** Keeps an answer for a while, since some take long to work out. */
class Cached<T> {
  private value: T | undefined;
  private at = -Infinity;

  get(now: number, work: () => T): T {
    if (this.value === undefined || now - this.at >= REFRESH_MS) {
      this.value = work();
      this.at = now;
    }
    return this.value;
  }

  forget(): void {
    this.value = undefined;
  }
}

/** Turns the state of the running game into advice. Throws if it can't. */
export class Advisor {
  private game: PageGame["game"] | null = null;
  private target: PagePlayer | null = null;
  private land = NO_LAND;
  private landAskedAt = -Infinity;
  private readonly bestRatio = new Cached<number | null>();
  private readonly safeTroops = new Cached<number>();
  private readonly targets = new Cached<Target[]>();

  /** Call once per update, before asking for advice. False if not playing. */
  observe(page: PageGame, pointed: TileRef | null, now: number): boolean {
    const { game } = page;
    if (game !== this.game) this.reset(game);
    const me = game.myPlayer();
    if (!me?.isAlive() || game.inSpawnPhase()) return false;
    if (this.follow(me, pointed)) this.bestRatio.forget();
    this.refreshLand(me, now);
    return true;
  }

  attackAdvice(page: PageGame, now: number): AttackAdvice | null {
    const { me, rules } = this.read(page);
    const targetID = this.target?.smallID() ?? 0;
    const situation = attackSituation(
      rules,
      me,
      this.target,
      this.land.theirs.get(targetID),
    );
    const ratio = page.uiState.attackRatio;
    const bestRatio = this.bestRatio.get(now, () =>
      bestAttackRatio(rules, situation),
    );
    const attackAt = attackAtTroops(rules, situation, ratio);
    if (attackAt === null || bestRatio === null) return null;
    return {
      targetID,
      targetName: this.target?.displayName() ?? "empty land",
      ratio,
      attackAt,
      maxTroops: situation.maxTroops,
      bestRatio,
    };
  }

  /** Troops to keep home, or 0 when no neighbour is a danger. */
  safety(page: PageGame, now: number): number {
    return this.safeTroops.get(now, () => {
      const { me, rules } = this.read(page);
      return safeHomeTroops(rules, me, this.rivals(me, this.land.mine));
    });
  }

  /** Neighbours by how much land an attack now would take, best first. */
  bestTargets(page: PageGame, now: number): Target[] {
    return this.targets.get(now, () => {
      const { me, rules } = this.read(page);
      const empty = this.land.theirs.get(0);
      return rankTargets(
        rules,
        me,
        me.troops() * page.uiState.attackRatio,
        this.rivals(me, this.land.theirs),
        empty ?? null,
      );
    });
  }

  private read({ game }: PageGame): { me: PagePlayer; rules: LiveRules } {
    const me = game.myPlayer()!;
    return { me, rules: new LiveRules(game.config(), me) };
  }

  /** The living neighbours who may attack me, and I them. */
  private rivals(me: PagePlayer, fronts: Map<number, LandFront>): Rival[] {
    const rivals: Rival[] = [];
    for (const player of this.game!.players()) {
      const front = fronts.get(player.smallID());
      if (front && player.isAlive() && !me.isFriendly(player)) {
        rivals.push({ player, front });
      }
    }
    return rivals;
  }

  /** null when no nuke is being aimed or no silo can launch it. */
  interceptors(page: PageGame, target: TileRef | null): number | null {
    const { game, uiState } = page;
    const type = uiState.ghostStructure;
    if (type !== UnitType.AtomBomb && type !== UnitType.HydrogenBomb) {
      return null;
    }
    const me = game.myPlayer();
    if (target === null || !me?.isAlive()) return null;
    // Throws if the game no longer calls it that, where units() finds none.
    if (!game.config().unitInfo(UnitType.SAMLauncher)) return null;
    const silo = findBestSilo(me, game, target, type);
    if (silo === null) return null;

    const rules = new LiveRules(game.config(), me);
    const teammates = new Set(
      game
        .players()
        .filter((p) => me.isOnSameTeam(p))
        .map((p) => p.smallID()),
    );
    const allies = new Set(me.allies().map((p) => p.smallID()));
    const betrayed =
      allies.size === 0
        ? allies
        : listNukeBreakAlliance({
            game,
            targetTile: target,
            magnitude: rules.nukeMagnitudes(type),
            threshold: rules.nukeAllianceBreakThreshold(type),
          });
    return countNukeInterceptors(
      game,
      rules,
      collectThreateningSams(game, me, teammates, allies, betrayed),
      {
        type,
        from: silo.tile(),
        to: target,
        directionUp: uiState.rocketDirectionUp,
      },
    );
  }

  private reset(game: PageGame["game"]): void {
    this.game = game;
    this.target = null;
    this.land = NO_LAND;
    this.landAskedAt = -Infinity;
    this.bestRatio.forget();
    this.safeTroops.forget();
    this.targets.forget();
  }

  /** Own land, allies and water keep the last target. */
  private follow(me: PagePlayer, tile: TileRef | null): boolean {
    const last = this.target;
    if (last !== null && (!last.isAlive() || me.isFriendly(last))) {
      this.target = null;
    }
    if (tile !== null) {
      const game = this.game!;
      const owner = game.owner(tile);
      if (!owner.isPlayer()) {
        if (game.isLand(tile) && !game.isImpassable(tile)) this.target = null;
      } else if (
        owner.smallID() !== me.smallID() &&
        !me.isFriendly(owner as PagePlayer)
      ) {
        this.target = owner as PagePlayer;
      }
    }
    return this.target !== last;
  }

  private refreshLand(me: PagePlayer, now: number): void {
    if (now - this.landAskedAt < REFRESH_MS) return;
    this.landAskedAt = now;
    const game = this.game!;
    me.borderTiles().then(
      ({ borderTiles }) => {
        if (game !== this.game) return;
        this.land = scanBorderland(game, me, borderTiles);
      },
      () => {
        // The last known border still gives good advice.
      },
    );
  }
}
