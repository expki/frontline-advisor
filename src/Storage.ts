// Remembers small choices between visits. A browser that blocks site storage
// throws on any use of it, and forgetting a choice is no reason to fail.

export function recall(key: string): string | null {
  try {
    return localStorage.getItem(`frontline-advisor.${key}`);
  } catch {
    return null;
  }
}

export function remember(key: string, value: string): void {
  try {
    localStorage.setItem(`frontline-advisor.${key}`, value);
  } catch {
    // It lasts until the page closes.
  }
}
