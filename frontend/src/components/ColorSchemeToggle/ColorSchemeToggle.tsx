"use client";

import { SegmentedControl } from "@mantine/core";
import { useAppTheme, type AppThemeMode } from "@/theme";

const THEME_OPTIONS: Array<{ label: string; value: AppThemeMode }> = [
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
  { label: "Editorial", value: "editorial" },
];

export function ColorSchemeToggle() {
  const { themeMode, setThemeMode } = useAppTheme();

  return (
    <SegmentedControl
      aria-label="Theme switcher"
      value={themeMode}
      onChange={(value) => setThemeMode(value as AppThemeMode)}
      data={THEME_OPTIONS}
      size="xs"
    />
  );
}
