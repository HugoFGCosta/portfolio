import { refreshLanguage } from "./i18n.js";

export function pickTheme(stored, prefersDark) {
  if (stored === "light" || stored === "dark") return stored;
  return prefersDark ? "dark" : "light";
}

function applyTheme(theme, button) {
  const toDark = theme === "light";
  document.documentElement.dataset.theme = theme;
  button.dataset.i18n = toDark ? "theme_to_dark" : "theme_to_light";
  button.dataset.i18nLabel = toDark ? "theme_to_dark_label" : "theme_to_light_label";
  refreshLanguage();
}

export function initTheme() {
  const button = document.querySelector("[data-theme-toggle]");
  if (!button) return;

  let stored = null;
  try {
    stored = localStorage.getItem("theme");
  } catch {
    // storage blocked, follow the system setting
  }
  applyTheme(pickTheme(stored, matchMedia("(prefers-color-scheme: dark)").matches), button);

  button.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next, button);
    try {
      localStorage.setItem("theme", next);
    } catch {
      // the choice just won't be remembered
    }
  });
}
