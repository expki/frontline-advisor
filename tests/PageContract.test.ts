import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// The add-on reads the running game by these names. A failure here after
// updating the submodule means the next release of the game may break it.
const client = path.join(import.meta.dirname, "../openfront/src/client");
const CONTRACT: Record<string, string[]> = {
  "view/GameView.ts": [
    ...["anyUnitNearby", "config", "euclideanDistSquared", "hasFallout"],
    ...["forEachTileInCircle", "hasUnitNearby", "height", "inSpawnPhase"],
    ...["isImpassable", "isLand", "isValidCoord", "manhattanDist", "myPlayer"],
    ...["nearbyUnits", "neighbors", "numLandTiles", "numTilesWithFallout"],
    ...["owner", "ownerID", "playerBySmallID", "players", "ref"],
    ...["terrainType", "ticks", "units", "x", "y"],
  ],
  "view/PlayerView.ts": [
    ...["allies", "borderTiles", "displayName", "id", "isAlive"],
    ...["isDisconnected", "isFriendly", "isLobbyCreator", "isOnSameTeam"],
    ...["incomingAttacks", "outgoingAttacks"],
    ...["isPlayer", "isTraitor", "numTilesOwned", "smallID", "troops", "type"],
    ...["units"],
  ],
  "view/UnitView.ts": [
    ...["isActive", "isInCooldown", "isUnderConstruction", "level"],
    ...["missileTimerQueue", "owner", "tile"],
  ],
  "TransformHandler.ts": [
    "screenToWorldCoordinates",
    "worldToScreenCoordinates",
  ],
};
const UI_STATE = ["attackRatio", "ghostStructure", "rocketDirectionUp"];
const MARKERS = [
  "data-troop-bar",
  "data-ratio-track",
  "data-attack-ratio-label",
  // The auto button works the slider the way a player does.
  'type="range"',
  "@input=${(e: Event) => this.handleRatioSliderInput(e)}",
];

const read = (file: string) => fs.readFileSync(path.join(client, file), "utf8");

it.each(Object.entries(CONTRACT))(
  "%s still has what we call",
  (file, names) => {
    const source = read(file);
    const missing = names.filter(
      (name) => !new RegExp(`^  (async )?${name}[(<]`, "m").test(source),
    );
    expect(missing).toEqual([]);
  },
);

it("the UI state still has what we read", () => {
  const source = read("UIState.ts");
  const missing = UI_STATE.filter((name) => !source.includes(`  ${name}:`));
  expect(missing).toEqual([]);
});

it("the control panel still has the bars we line up with", () => {
  const source = read("hud/layers/ControlPanel.ts");
  expect(MARKERS.filter((name) => !source.includes(name))).toEqual([]);
});
