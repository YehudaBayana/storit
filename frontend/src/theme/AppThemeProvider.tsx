"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { MantineProvider } from "@mantine/core";
import {
  APP_THEME_STORAGE_KEY,
  DESIGN_TOKENS,
  isAppThemeMode,
  type AppThemeMode,
} from "./designTokens";
import { buildCssVariablesResolver, buildMantineTheme } from "./createAppTheme";

interface AppThemeContextValue {
  themeMode: AppThemeMode;
  setThemeMode: (mode: AppThemeMode) => void;
}

const AppThemeContext = createContext<AppThemeContextValue>({
  themeMode: DESIGN_TOKENS.defaultMode,
  setThemeMode: () => {},
});

function readStoredThemeMode(): AppThemeMode {
  if (typeof window === "undefined") {
    return DESIGN_TOKENS.defaultMode;
  }

  try {
    const saved = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
    if (isAppThemeMode(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }

  return DESIGN_TOKENS.defaultMode;
}

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeModeState] = useState<AppThemeMode>(readStoredThemeMode);

  const setThemeMode = useCallback((mode: AppThemeMode) => {
    setThemeModeState(mode);
    try {
      window.localStorage.setItem(APP_THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-app-theme", themeMode);
  }, [themeMode]);

  const theme = useMemo(() => buildMantineTheme(themeMode), [themeMode]);
  const cssVariablesResolver = useMemo(() => buildCssVariablesResolver(themeMode), [themeMode]);
  const forceColorScheme = themeMode === "dark" ? "dark" : "light";

  const contextValue = useMemo(
    () => ({
      themeMode,
      setThemeMode,
    }),
    [themeMode, setThemeMode],
  );

  return (
    <AppThemeContext.Provider value={contextValue}>
      <MantineProvider
        theme={theme}
        cssVariablesResolver={cssVariablesResolver}
        forceColorScheme={forceColorScheme}
      >
        {children}
      </MantineProvider>
    </AppThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(AppThemeContext);
}
