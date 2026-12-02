"use strict";

(() => {
  const key = "byteclass-theme";
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const browserColor = document.querySelector('meta[name="theme-color"]');
  let preference = null;
  let button;

  function storedPreference() {
    try {
      const value = localStorage.getItem(key);
      return value === "dark" || value === "light" ? value : null;
    } catch {
      return null;
    }
  }

  function applyTheme() {
    const theme = preference ?? (system.matches ? "dark" : "light");
    const dark = theme === "dark";
    document.documentElement.dataset.theme = theme;
    browserColor.content = dark ? "#14131b" : "#f8f8fb";
    if (button) {
      button.setAttribute("aria-pressed", String(dark));
      button.title = dark ? "Переключить на светлую тему" : "Переключить на тёмную тему";
    }
  }

  preference = storedPreference();
  applyTheme();
  system.addEventListener("change", applyTheme);
  window.addEventListener("storage", (event) => {
    if (event.key !== key && event.key !== null) return;
    preference = storedPreference();
    applyTheme();
  });
  document.addEventListener("DOMContentLoaded", () => {
    button = document.getElementById("theme-toggle");
    applyTheme();
    button.addEventListener("click", () => {
      preference = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      applyTheme();
      try {
        localStorage.setItem(key, preference);
      } catch {
        // The selection still applies to this page when storage is unavailable.
      }
    });
  });
})();
