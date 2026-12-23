import type { AttackAdvice } from "./Advisor";
import type { PageUIState } from "./PageTypes";
import { recall, remember } from "./Storage";

/** The advice moves in steps of 5%. One step back and forth is just noise. */
const WORTH_MOVING = 0.075;
const SAME = 0.005;

/** Works the game's own slider, exactly as dragging it would. */
function moveSlider(uiState: PageUIState, ratio: number): void {
  const slider = document.querySelector<HTMLInputElement>(
    "control-panel input[type=range]",
  );
  if (slider === null) throw new Error("no attack ratio slider");
  slider.value = String(Math.round(ratio * 100));
  slider.dispatchEvent(new Event("input", { bubbles: true }));
  if (Math.abs(uiState.attackRatio - ratio) > SAME * 2) {
    throw new Error("the attack ratio slider did not respond");
  }
}

/**
 * Keeps the attack ratio at the one advised for the target. It only moves the
 * slider, every attack is still the player's. Moving the slider by hand or
 * with the hotkeys turns it off.
 */
export class AutoRatio {
  private on = recall("auto") === "on";
  /** Where this left the slider, or null if it has not moved it yet. */
  private left: { ratio: number; targetID: number } | null = null;

  get enabled(): boolean {
    return this.on;
  }

  toggle(): void {
    this.set(!this.on);
  }

  private set(on: boolean): void {
    this.on = on;
    this.left = null;
    remember("auto", on ? "on" : "off");
  }

  /** Returns whether it moved the slider. */
  follow(uiState: PageUIState, advice: AttackAdvice | null): boolean {
    if (!this.on) return false;
    if (advice === null) {
      // Between games the game resets the slider, which is not the player.
      this.left = null;
      return false;
    }
    const { left } = this;
    const current = uiState.attackRatio;
    if (left !== null && Math.abs(current - left.ratio) > SAME) {
      this.set(false);
      return false;
    }
    const worthIt =
      left?.targetID === advice.targetID
        ? Math.abs(advice.bestRatio - current) >= WORTH_MOVING
        : Math.abs(advice.bestRatio - current) > SAME;
    try {
      if (worthIt) moveSlider(uiState, advice.bestRatio);
    } catch (error) {
      this.set(false);
      throw error;
    }
    this.left = { ratio: uiState.attackRatio, targetID: advice.targetID };
    return worthIt;
  }
}
