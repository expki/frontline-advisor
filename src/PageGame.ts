import type { PageTransform, PageUIState, PageView } from "./PageTypes";

/** What the add-on needs from the running game. */
export interface PageGame {
  game: PageView;
  transform: PageTransform;
  uiState: PageUIState;
}

type Guard = (value: object) => boolean;

const has =
  (...names: string[]): Guard =>
  (value) =>
    names.every((name) => name in value);

// Recognised by what they can do, so renamed properties still match.
const SHAPES: Record<keyof PageGame, Guard> = {
  game: has("myPlayer", "config", "units", "owner", "ref", "ticks"),
  transform: has("screenToWorldCoordinates", "worldToScreenCoordinates"),
  uiState: has("attackRatio", "ghostStructure"),
};

/** Where these live today. Any other element is the fallback. */
const LIKELY_HOSTS = ["build-menu", "control-panel", "player-info-overlay"];

function findIn(element: Element, guard: Guard): object | null {
  // Lit keeps public properties on the prototype and their values behind them.
  for (
    let level: object | null = element;
    level !== null && level !== HTMLElement.prototype;
    level = Object.getPrototypeOf(level) as object | null
  ) {
    for (const name of Object.getOwnPropertyNames(level)) {
      try {
        const value = (element as unknown as Record<string, unknown>)[name];
        if (typeof value === "object" && value !== null && guard(value)) {
          return value;
        }
      } catch {
        // A getter that is not ready yet is simply not a match.
      }
    }
  }
  return null;
}

/** Finds the running game through the elements on the page. */
export class PageGameFinder {
  private readonly hosts = new Map<keyof PageGame, Element>();
  private nextFullScanAt = 0;

  find(now: number): PageGame | null {
    const game = this.locate("game", now);
    const transform = this.locate("transform", now);
    const uiState = this.locate("uiState", now);
    if (game === null || transform === null || uiState === null) return null;
    return { game, transform, uiState } as PageGame;
  }

  private locate(key: keyof PageGame, now: number): object | null {
    const known = this.hosts.get(key);
    if (known?.isConnected) {
      const value = findIn(known, SHAPES[key]);
      if (value !== null) return value;
    }
    this.hosts.delete(key);
    const likely = LIKELY_HOSTS.flatMap((tag) => [
      ...document.querySelectorAll(tag),
    ]);
    const found = this.search(key, likely);
    if (found !== null || now < this.nextFullScanAt) return found;

    this.nextFullScanAt = now + 5000;
    const all = [...document.querySelectorAll("*")];
    return this.search(
      key,
      all.filter((e) => e.localName.includes("-")),
    );
  }

  private search(key: keyof PageGame, elements: Element[]): object | null {
    for (const element of elements) {
      const value = findIn(element, SHAPES[key]);
      if (value !== null) {
        this.hosts.set(key, element);
        return value;
      }
    }
    return null;
  }
}
