"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

const themeEvent = "novamart-theme-change";

function subscribeTheme(callback: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");

  media.addEventListener("change", callback);
  window.addEventListener(themeEvent, callback);
  window.addEventListener("storage", callback);

  return () => {
    media.removeEventListener("change", callback);
    window.removeEventListener(themeEvent, callback);
    window.removeEventListener("storage", callback);
  };
}

function readTheme() {
  return (
    document.documentElement.dataset.theme ??
    (window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light")
  );
}

export default function ThemeToggle() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    readTheme,
    () => "light"
  );

  const label =
    theme === "dark"
      ? "Switch to light mode"
      : "Switch to dark mode";

  function toggle() {
    const next = readTheme() === "dark" ? "light" : "dark";

    document.documentElement.dataset.theme = next;

    try {
      localStorage.setItem("novamart-theme", next);
    } catch {
      // Theme switching remains available for this visit.
    }

    window.dispatchEvent(new Event(themeEvent));
  }

  return (
    <button
      className="nm-icon-button nm-theme"
      aria-label={label}
      title={label}
      onClick={toggle}
      type="button"
    >
      <Moon
        className="nm-moon"
        size={20}
        aria-hidden="true"
      />

      <Sun
        className="nm-sun"
        size={20}
        aria-hidden="true"
      />
    </button>
  );
}