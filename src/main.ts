import { Advisor } from "./Advisor";
import { AutoRatio } from "./AutoRatio";
import { Overlay } from "./Overlay";
import { PageGame, PageGameFinder } from "./PageGame";

// The game ticks ten times a second, so faster would show nothing new.
const UPDATE_MS = 100;
const IDLE_MS = 1000;

const finder = new PageGameFinder();
const advisor = new Advisor();
const auto = new AutoRatio();
const overlay = new Overlay(() => {
  auto.toggle();
  update();
});
const pointer = { x: 0, y: 0, onMap: false };
const reported = new Set<string>();

/**
 * Parts of the game's menus are custom elements. The map is not inside one, and
 * neither is it inside the add-on's own layer.
 */
function isMap(target: EventTarget | null): boolean {
  for (let e = target as Element | null; e; e = e.parentElement) {
    if (e.localName?.includes("-")) return false;
    if (e.matches?.("button, input, a, [role=dialog], #frontline-advisor")) {
      return false;
    }
  }
  return true;
}

function pointedTile({ game, transform }: PageGame): number | null {
  if (!pointer.onMap) return null;
  const { x, y } = transform.screenToWorldCoordinates(pointer.x, pointer.y);
  return game.isValidCoord(x, y) ? game.ref(x, y) : null;
}

/**
 * Runs one feature. If a new version of the game broke it, that feature shows
 * nothing, since wrong advice is worse than none. The others carry on.
 */
function attempt<T>(feature: string, run: () => T | null): T | null {
  try {
    return run();
  } catch (error) {
    if (!reported.has(feature)) {
      reported.add(feature);
      console.warn(`[Frontline Advisor] ${feature} is unavailable`, error);
    }
    return null;
  }
}

/** Builds of the game with this advice built in do not need it twice. */
function alreadyBuiltIn(): boolean {
  const panel = document.querySelector("control-panel");
  return panel !== null && "_attackAt" in panel;
}

function update(): number {
  const now = performance.now();
  const page = attempt("finding the game", () => finder.find(now));
  if (page === null || alreadyBuiltIn()) {
    overlay.hide();
    return IDLE_MS;
  }
  overlay.attach();
  const tile = attempt("following the pointer", () => pointedTile(page));
  const playing = attempt("reading the game", () =>
    advisor.observe(page, tile, now),
  );
  const advise = () =>
    playing
      ? attempt("attack advice", () => advisor.attackAdvice(page, now))
      : null;
  let advice = advise();
  const moved = attempt("auto attack size", () =>
    auto.follow(page.uiState, advice),
  );
  if (moved) advice = advise();
  overlay.showAttack(
    advice,
    playing ? attempt("safety line", () => advisor.safety(page, now)) : null,
  );
  overlay.showAuto(playing ? auto.enabled : null);
  overlay.showTargets(
    playing
      ? attempt("best targets", () => advisor.bestTargets(page, now))
      : null,
  );
  overlay.showInterceptors(
    attempt("interceptor count", () => advisor.interceptors(page, tile)),
  );
  return UPDATE_MS;
}

function loop(): void {
  const wait = attempt("drawing", update) ?? IDLE_MS;
  setTimeout(loop, wait);
}

window.addEventListener(
  "pointermove",
  (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.onMap = isMap(e.target);
    overlay.moveInterceptors(e.clientX, e.clientY);
  },
  { capture: true, passive: true },
);
// A click may land before the next update, so catch up with the new target
// before the game reads the attack size.
window.addEventListener(
  "pointerdown",
  (e) => {
    if (!auto.enabled || !isMap(e.target)) return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.onMap = true;
    attempt("drawing", update);
  },
  { capture: true, passive: true },
);
loop();
