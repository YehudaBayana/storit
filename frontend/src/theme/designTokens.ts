import type { MantineColorsTuple, MantineRadiusValues, MantineSpacingValues } from "@mantine/core";

export type AppThemeMode = "light" | "dark" | "editorial";

export const APP_THEME_STORAGE_KEY = "storit-app-theme-mode";

export interface SemanticColorTokens {
  primary: MantineColorsTuple;
  secondary: MantineColorsTuple;
  info: MantineColorsTuple;
  success: MantineColorsTuple;
  warning: MantineColorsTuple;
  error: MantineColorsTuple;
  neutral: MantineColorsTuple;
}

export interface SurfaceTokens {
  bodyBg: string;
  surfaceBg: string;
  elevatedBg: string;
  textColor: string;
  mutedTextColor: string;
  borderColor: string;
}

export interface DesignTokensConfig {
  defaultMode: AppThemeMode;
  colors: SemanticColorTokens;
  primaryColorByMode: Record<AppThemeMode, keyof SemanticColorTokens>;
  surfaces: Record<AppThemeMode, SurfaceTokens>;
  typography: {
    fontFamily: string;
    headingFontFamily: string;
    monospaceFontFamily: string;
    fontSizes: Record<"xs" | "sm" | "md" | "lg" | "xl", string>;
    headings: {
      fontWeight: string;
      sizes: {
        h1: { fontSize: string; lineHeight: string };
        h2: { fontSize: string; lineHeight: string };
        h3: { fontSize: string; lineHeight: string };
      };
    };
  };
  radius: MantineRadiusValues & { defaultRadius: "xs" | "sm" | "md" | "lg" | "xl" };
  spacing: MantineSpacingValues;
  shadows: Record<"xs" | "sm" | "md" | "lg" | "xl", string>;
  componentDefaults: {
    button: { radius: "xs" | "sm" | "md" | "lg" | "xl"; fw: number };
    card: {
      padding: "xs" | "sm" | "md" | "lg" | "xl";
      radius: "xs" | "sm" | "md" | "lg" | "xl";
      withBorder: boolean;
    };
    badge: { radius: "xs" | "sm" | "md" | "lg" | "xl"; variant: "filled" | "light" | "outline" };
    modal: { radius: "xs" | "sm" | "md" | "lg" | "xl"; centered: boolean };
    paper: { radius: "xs" | "sm" | "md" | "lg" | "xl" };
  };
}

export const DESIGN_TOKENS: DesignTokensConfig = {
  defaultMode: "editorial",
  colors: {
    primary: [
      "#f6efe9",
      "#e8d8cc",
      "#d4b8a4",
      "#bc9479",
      "#a47354",
      "#8c5a3c",
      "#734830",
      "#593725",
      "#3f271a",
      "#261710",
    ],
    secondary: [
      "#eff2ee",
      "#dce3da",
      "#c0cbbd",
      "#9fb09b",
      "#7e9379",
      "#61775c",
      "#4c5f48",
      "#394836",
      "#283326",
      "#181f17",
    ],
    info: [
      "#eef3f6",
      "#d7e3ea",
      "#b5cad6",
      "#8caabc",
      "#67899e",
      "#4d6e82",
      "#3b5768",
      "#2c424f",
      "#1e2e38",
      "#121c22",
    ],
    success: [
      "#eef4f0",
      "#d7e6dc",
      "#b3cfbd",
      "#88b298",
      "#619475",
      "#46785a",
      "#355f47",
      "#274936",
      "#1b3326",
      "#101f17",
    ],
    warning: [
      "#fbf3e6",
      "#f4e2c2",
      "#e8c892",
      "#d9ab62",
      "#c78e3c",
      "#ad7427",
      "#8b5b1d",
      "#6b4515",
      "#4c310f",
      "#2e1d08",
    ],
    error: [
      "#faecea",
      "#f1d0cb",
      "#e3a8a0",
      "#cf7a70",
      "#b85348",
      "#9c3d33",
      "#7d2e26",
      "#5f221c",
      "#431713",
      "#280d0a",
    ],
    neutral: [
      "#f5f2ed",
      "#eae4da",
      "#dad2c5",
      "#c4b9a8",
      "#a69986",
      "#857866",
      "#665b4d",
      "#4a4238",
      "#312b25",
      "#1c1815",
    ],
  },
  primaryColorByMode: {
    light: "info",
    dark: "secondary",
    editorial: "primary",
  },
  surfaces: {
    light: {
      bodyBg: "#f8fafc",
      surfaceBg: "#ffffff",
      elevatedBg: "#f1f5f9",
      textColor: "#0f172a",
      mutedTextColor: "#475569",
      borderColor: "#cbd5e1",
    },
    dark: {
      bodyBg: "#0f1311",
      surfaceBg: "#171c19",
      elevatedBg: "#202723",
      textColor: "#eef2ef",
      mutedTextColor: "#a8b5ac",
      borderColor: "#2e3832",
    },
    editorial: {
      bodyBg: "#f7f3ec",
      surfaceBg: "#fffdf9",
      elevatedBg: "#efe9de",
      textColor: "#2a211b",
      mutedTextColor: "#65584e",
      borderColor: "#d8cbb8",
    },
  },
  typography: {
    fontFamily: "Georgia, 'Times New Roman', serif",
    headingFontFamily: "Georgia, 'Times New Roman', serif",
    monospaceFontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    fontSizes: {
      xs: "0.75rem",
      sm: "0.875rem",
      md: "1rem",
      lg: "1.125rem",
      xl: "1.25rem",
    },
    headings: {
      fontWeight: "600",
      sizes: {
        h1: { fontSize: "2rem", lineHeight: "1.2" },
        h2: { fontSize: "1.5rem", lineHeight: "1.3" },
        h3: { fontSize: "1.25rem", lineHeight: "1.35" },
      },
    },
  },
  radius: {
    xs: "0.25rem",
    sm: "0.375rem",
    md: "0.5rem",
    lg: "0.75rem",
    xl: "1rem",
    defaultRadius: "md",
  },
  spacing: {
    xs: "0.5rem",
    sm: "0.75rem",
    md: "1rem",
    lg: "1.5rem",
    xl: "2rem",
  },
  shadows: {
    xs: "0 1px 2px rgba(42, 33, 27, 0.05)",
    sm: "0 2px 6px rgba(42, 33, 27, 0.08)",
    md: "0 6px 16px rgba(42, 33, 27, 0.1)",
    lg: "0 12px 28px rgba(42, 33, 27, 0.14)",
    xl: "0 20px 40px rgba(42, 33, 27, 0.18)",
  },
  componentDefaults: {
    button: { radius: "md", fw: 500 },
    card: { padding: "md", radius: "md", withBorder: true },
    badge: { radius: "sm", variant: "light" },
    modal: { radius: "md", centered: true },
    paper: { radius: "md" },
  },
};

export function isAppThemeMode(value: string | null | undefined): value is AppThemeMode {
  return value === "light" || value === "dark" || value === "editorial";
}
