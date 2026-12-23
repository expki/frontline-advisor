// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import type { AttackAdvice } from "../src/Advisor";
import { AutoRatio } from "../src/AutoRatio";

// Stands in for the game's control panel and its slider.
const uiState = {
  attackRatio: 0.2,
  ghostStructure: null,
  rocketDirectionUp: true,
};
let auto: AutoRatio;

const advice = (bestRatio: number, targetID = 1) =>
  ({ bestRatio, targetID }) as AttackAdvice;

beforeEach(() => {
  localStorage.clear();
  uiState.attackRatio = 0.2;
  document.body.innerHTML =
    '<control-panel><input type="range" min="1" max="100"></control-panel>';
  const slider = document.querySelector("input")!;
  slider.addEventListener("input", () => {
    uiState.attackRatio = Number(slider.value) / 100;
  });
  auto = new AutoRatio();
});

it("leaves the slider alone until it is turned on", () => {
  auto.follow(uiState, advice(0.45));
  expect(uiState.attackRatio).toBe(0.2);
});

it("follows the best size from target to target", () => {
  auto.toggle();
  auto.follow(uiState, advice(0.45, 1));
  expect(uiState.attackRatio).toBe(0.45);
  auto.follow(uiState, advice(0.5, 2));
  expect(uiState.attackRatio).toBe(0.5);
});

it("does not twitch over one step on the same target", () => {
  auto.toggle();
  auto.follow(uiState, advice(0.45));
  auto.follow(uiState, advice(0.5));
  expect(uiState.attackRatio).toBe(0.45);
  auto.follow(uiState, advice(0.55));
  expect(uiState.attackRatio).toBe(0.55);
});

it("turns off when the player picks a size", () => {
  auto.toggle();
  auto.follow(uiState, advice(0.45));
  uiState.attackRatio = 0.3;
  auto.follow(uiState, advice(0.45));
  expect(auto.enabled).toBe(false);
  expect(uiState.attackRatio).toBe(0.3);
});

it("stays on into the next game, which resets the slider", () => {
  auto.toggle();
  auto.follow(uiState, advice(0.45));
  auto.follow(uiState, null);
  uiState.attackRatio = 0.2;
  auto.follow(uiState, advice(0.45));
  expect(auto.enabled).toBe(true);
  expect(uiState.attackRatio).toBe(0.45);
  expect(new AutoRatio().enabled).toBe(true);
});

it("turns off if the slider is gone", () => {
  auto.toggle();
  document.body.innerHTML = "";
  expect(() => auto.follow(uiState, advice(0.45))).toThrow();
  expect(auto.enabled).toBe(false);
});

it("still works where the browser blocks storage", () => {
  const blocked = vi
    .spyOn(Storage.prototype, "getItem")
    .mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
  const fresh = new AutoRatio();
  blocked.mockRestore();
  expect(fresh.enabled).toBe(false);
});
