import { renderNumber, renderTroops } from "@openfront/engine-lib/Format";
import type { AttackAdvice } from "./Advisor";
import type { Target } from "./Neighbours";
import { recall, remember } from "./Storage";

const YELLOW = "#fde047";
const ORANGE = "#fb923c";
const RED = "#f87171";
const PANEL = "#0f172ae6";
const FONT = "system-ui,sans-serif";
const MAX_TARGETS = 5;

function box(css: string, tag = "div"): HTMLElement {
  const element = document.createElement(tag);
  element.style.cssText = `position:fixed;display:none;pointer-events:none;${css}`;
  return element;
}

/** The first of these on the page that is really showing. */
function visibleRect(selectors: string[]): DOMRect | null {
  for (const selector of selectors) {
    for (const element of document.querySelectorAll(selector)) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const top = document.elementFromPoint(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      // Something else on top, such as a menu, means the marks must go too.
      if (top?.closest("control-panel")) return rect;
    }
  }
  return null;
}

const troopBar = () => visibleRect(["[data-troop-bar]"]);
const slider = () =>
  visibleRect(["[data-ratio-track]", "control-panel input[type=range]"]);

/**
 * The add-on's own layer above the page. It never changes the game's elements,
 * only lines its marks up with them.
 */
export class Overlay {
  private readonly root = document.createElement("div");
  private readonly attackAt = box("width:2px;box-shadow:0 0 2px #000;");
  private readonly safe = box(
    `width:2px;background:${RED};box-shadow:0 0 2px #000;`,
  );
  private readonly best = box(
    `width:4px;height:14px;border-radius:2px;background:${YELLOW};box-shadow:0 0 2px #000;`,
  );
  private readonly note = box(
    `bottom:30%;left:8px;padding:4px 8px;border-radius:6px;background:${PANEL};color:${YELLOW};font:600 13px ${FONT};`,
  );
  private readonly nuke = box(
    `transform:translate(-50%,0);white-space:nowrap;font:700 16px ${FONT};text-shadow:0 0 3px #000,0 0 3px #000,0 0 3px #000;`,
  );
  private readonly auto = box(
    `box-sizing:border-box;width:48px;height:22px;padding:0;border-radius:6px;font:700 11px ${FONT};cursor:pointer;pointer-events:auto;`,
    "button",
  );
  private readonly targets = box(
    `right:8px;top:35%;width:210px;border-radius:8px;background:${PANEL};color:#fff;font:500 12px ${FONT};pointer-events:auto;overflow:hidden;`,
  );
  private readonly targetsTitle = document.createElement("button");
  private readonly targetsList = document.createElement("div");
  private collapsed = recall("targets") === "collapsed";

  constructor(onAuto: () => void) {
    this.root.id = "frontline-advisor";
    this.root.style.cssText =
      "position:fixed;inset:0;pointer-events:none;z-index:2147483000;";
    this.auto.textContent = "AUTO";
    this.auto.title =
      "Keep the attack size at the best one for the target you point at. Moving the slider yourself turns this off.";
    this.auto.addEventListener("click", onAuto);

    this.targetsTitle.style.cssText = `display:block;width:100%;padding:6px 8px;border:0;background:none;color:${YELLOW};font:700 12px ${FONT};text-align:start;cursor:pointer;`;
    this.targetsTitle.title =
      "Land your current attack size would take from each neighbour, most first.";
    this.targetsTitle.addEventListener("click", () => {
      this.collapsed = !this.collapsed;
      remember("targets", this.collapsed ? "collapsed" : "open");
    });
    this.targets.append(this.targetsTitle, this.targetsList);
    this.root.append(
      this.safe,
      this.attackAt,
      this.best,
      this.note,
      this.nuke,
      this.auto,
      this.targets,
    );
  }

  attach(): void {
    if (!this.root.isConnected) document.body.append(this.root);
  }

  private drawOnBar(line: HTMLElement, bar: DOMRect, share: number): void {
    line.style.left = `${bar.left + bar.width * Math.min(1, share) - 1}px`;
    line.style.top = `${bar.top}px`;
    line.style.height = `${bar.height}px`;
    line.style.display = "block";
  }

  showAttack(advice: AttackAdvice | null, safeTroops: number | null): void {
    for (const e of [this.attackAt, this.safe, this.best, this.note]) {
      e.style.display = "none";
    }
    if (advice === null) return;

    const left = advice.attackAt * (1 - advice.ratio);
    const risky = safeTroops !== null && left < safeTroops;
    const bar = troopBar();
    const track = slider();
    if (bar !== null) {
      if (safeTroops !== null && safeTroops > 0) {
        this.drawOnBar(this.safe, bar, safeTroops / advice.maxTroops);
      }
      this.attackAt.style.background = risky ? ORANGE : YELLOW;
      this.drawOnBar(this.attackAt, bar, advice.attackAt / advice.maxTroops);
    }
    if (track !== null) {
      // The game's slider runs from 1 to 100.
      const share = (advice.bestRatio * 100 - 1) / 99;
      this.best.style.left = `${track.left + track.width * share - 2}px`;
      this.best.style.top = `${track.top + track.height / 2 - 7}px`;
      this.best.style.display = "block";
    }
    // Words take over for a mark that has lost its place on the page.
    if (bar === null && track !== null) {
      const keep =
        safeTroops !== null && safeTroops > 0
          ? ` Keep ${renderTroops(safeTroops)} home.`
          : "";
      this.note.textContent = `${advice.targetName}: with ${Math.round(advice.ratio * 100)}%, attack at ${renderTroops(advice.attackAt)}. Best is ${Math.round(advice.bestRatio * 100)}%.${keep}`;
      this.note.style.display = "block";
    }
  }

  /** Beside the attack size, or above it where the panel fills the screen. */
  showAuto(on: boolean | null): void {
    const beside = visibleRect([
      "[data-attack-ratio-label]",
      "[data-ratio-popup-button]",
      "[data-ratio-track]",
      "control-panel input[type=range]",
    ]);
    this.auto.style.display = on === null || !beside ? "none" : "block";
    if (on === null || !beside) return;
    const fits = beside.left >= 72;
    this.auto.style.left = `${fits ? beside.left - 68 : 8}px`;
    this.auto.style.top = `${fits ? beside.top + beside.height / 2 - 11 : beside.top - 40}px`;
    this.auto.style.background = on ? YELLOW : PANEL;
    this.auto.style.color = on ? "#0f172a" : "#cbd5e1";
    this.auto.style.border = `1px solid ${on ? YELLOW : "#475569"}`;
    this.auto.setAttribute("aria-pressed", String(on));
  }

  showTargets(targets: readonly Target[] | null): void {
    const show = targets !== null && targets.length > 0 && slider() !== null;
    this.targets.style.display = show ? "block" : "none";
    if (!show) return;
    this.targetsTitle.textContent = `${this.collapsed ? "▸" : "▾"} Best targets now`;
    this.targetsList.replaceChildren(
      ...(this.collapsed ? [] : targets.slice(0, MAX_TARGETS).map(targetRow)),
    );
  }

  showInterceptors(count: number | null): void {
    this.nuke.style.display = count === null ? "none" : "block";
    if (count === null) return;
    this.nuke.textContent = `${count} interceptor${count === 1 ? "" : "s"}`;
    this.nuke.style.color = count > 0 ? RED : "#fff";
  }

  /** Below the cost the game writes under the cursor. */
  moveInterceptors(x: number, y: number): void {
    this.nuke.style.left = `${x}px`;
    this.nuke.style.top = `${y + 36}px`;
  }

  hide(): void {
    this.showAttack(null, null);
    this.showAuto(null);
    this.showTargets(null);
    this.showInterceptors(null);
  }
}

function targetRow(target: Target): HTMLElement {
  const row = document.createElement("div");
  row.style.cssText = "padding:3px 8px 5px;border-top:1px solid #1e293b;";
  const line = document.createElement("div");
  line.style.cssText = "display:flex;gap:8px;";
  const name = document.createElement("span");
  name.style.cssText =
    "flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
  name.textContent = target.name;
  const tiles = document.createElement("span");
  tiles.textContent = `+${renderNumber(target.tiles)} tiles`;
  line.append(name, tiles);
  row.append(line);

  const opening = [
    target.armyAway ? "army away" : "",
    target.underAttack ? "under attack" : "",
  ].filter(Boolean);
  if (opening.length > 0) {
    const flags = document.createElement("div");
    flags.style.cssText = `color:${ORANGE};font-size:11px;`;
    flags.textContent = opening.join(", ");
    row.append(flags);
  }
  return row;
}
