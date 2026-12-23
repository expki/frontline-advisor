import { TileRef } from "@openfront/engine-api/game/GameMap";
import { TerraNullius, UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  GameLike,
  PlayerLike,
  UnitLike,
} from "@openfront/engine-api/game/ReadViews";
import { Config } from "@openfront/engine-lib/configuration/Config";

// The parts of the running game the add-on reads. tests/PageContract.test.ts
// checks that the game in the submodule still has every one of them.

export interface PageUnit extends UnitLike {
  isInCooldown(): boolean;
  missileTimerQueue(): readonly number[];
}

export interface PagePlayer extends PlayerLike {
  units(type: UnitType): readonly PageUnit[];
  isAlive(): boolean;
  displayName(): string;
  isTraitor(): boolean;
  isDisconnected(): boolean;
  isOnSameTeam(other: PagePlayer): boolean;
  isFriendly(other: PagePlayer): boolean;
  allies(): readonly PagePlayer[];
  incomingAttacks(): readonly { troops: number }[];
  outgoingAttacks(): readonly { troops: number }[];
  borderTiles(): Promise<{ borderTiles: Iterable<TileRef> }>;
}

export interface PageView extends GameLike {
  config(): Config;
  ticks(): number;
  inSpawnPhase(): boolean;
  myPlayer(): PagePlayer | null;
  players(): readonly PagePlayer[];
  playerBySmallID(id: number): PlayerLike | TerraNullius;
  units(type: UnitType): readonly PageUnit[];
  hasUnitNearby(
    tile: TileRef,
    range: number,
    type: UnitType,
    playerId: string | null,
  ): boolean;
}

export interface PageTransform {
  screenToWorldCoordinates(x: number, y: number): { x: number; y: number };
}

export interface PageUIState {
  attackRatio: number;
  ghostStructure: UnitType | null;
  rocketDirectionUp: boolean;
}
