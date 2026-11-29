
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

import "./ThemeSwitcher.css";

const THEME_STORAGE_KEY = "nexamart-theme";

const getInitialTheme = () => {
  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);

    return savedTheme === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
};

export default function ThemeSwitcher() {
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const handleThemeChange = (nextTheme) => {
    if (nextTheme === theme) return;

    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Theme remains available for the current session.
    }

    setTheme(nextTheme);
  };

  return (
    <aside
      className="theme-switcher"
      aria-label="Appearance settings"
    >
      <span className="theme-switcher__label">
        Appearance
      </span>

      <div
        className="theme-switcher__options"
        role="group"
        aria-label="Choose website theme"
      >
        <button
          type="button"
          className={`theme-switcher__button ${
            theme === "light" ? "is-active" : ""
          }`}
          onClick={() => handleThemeChange("light")}
          aria-pressed={theme === "light"}
          aria-label="Enable light theme"
        >
          <Sun size={16} />
          <span>Light</span>
        </button>

        <button
          type="button"
          className={`theme-switcher__button ${
            theme === "dark" ? "is-active" : ""
          }`}
          onClick={() => handleThemeChange("dark")}
          aria-pressed={theme === "dark"}
          aria-label="Enable dark theme"
        >
          <Moon size={16} />
          <span>Dark</span>
        </button>
      </div>
    </aside>
  );
}
