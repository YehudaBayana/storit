import { createTheme, type CSSVariablesResolver, type MantineThemeOverride } from "@mantine/core";
import { DESIGN_TOKENS, type AppThemeMode } from "./designTokens";

export function buildMantineTheme(mode: AppThemeMode): MantineThemeOverride {
  const primaryColor = DESIGN_TOKENS.primaryColorByMode[mode];

  return createTheme({
    primaryColor,
    colors: {
      primary: DESIGN_TOKENS.colors.primary,
      secondary: DESIGN_TOKENS.colors.secondary,
      info: DESIGN_TOKENS.colors.info,
      success: DESIGN_TOKENS.colors.success,
      warning: DESIGN_TOKENS.colors.warning,
      error: DESIGN_TOKENS.colors.error,
      neutral: DESIGN_TOKENS.colors.neutral,
      gray: DESIGN_TOKENS.colors.neutral,
    },
    fontFamily: DESIGN_TOKENS.typography.fontFamily,
    headings: {
      fontFamily: DESIGN_TOKENS.typography.headingFontFamily,
      fontWeight: DESIGN_TOKENS.typography.headings.fontWeight,
      sizes: DESIGN_TOKENS.typography.headings.sizes,
    },
    fontSizes: DESIGN_TOKENS.typography.fontSizes,
    defaultRadius: DESIGN_TOKENS.radius.defaultRadius,
    spacing: DESIGN_TOKENS.spacing,
    shadows: DESIGN_TOKENS.shadows,
    components: {
      Button: {
        defaultProps: {
          radius: DESIGN_TOKENS.componentDefaults.button.radius,
          fw: DESIGN_TOKENS.componentDefaults.button.fw,
        },
      },
      Card: {
        defaultProps: {
          padding: DESIGN_TOKENS.componentDefaults.card.padding,
          radius: DESIGN_TOKENS.componentDefaults.card.radius,
          withBorder: DESIGN_TOKENS.componentDefaults.card.withBorder,
        },
      },
      Badge: {
        defaultProps: {
          radius: DESIGN_TOKENS.componentDefaults.badge.radius,
          variant: DESIGN_TOKENS.componentDefaults.badge.variant,
        },
      },
      Modal: {
        defaultProps: {
          radius: DESIGN_TOKENS.componentDefaults.modal.radius,
          centered: DESIGN_TOKENS.componentDefaults.modal.centered,
        },
      },
      Paper: {
        defaultProps: {
          radius: DESIGN_TOKENS.componentDefaults.paper.radius,
        },
      },
    },
  });
}

export function buildCssVariablesResolver(mode: AppThemeMode): CSSVariablesResolver {
  const activeSurface = DESIGN_TOKENS.surfaces[mode];

  return () => ({
    variables: {
      "--app-surface-body": activeSurface.bodyBg,
      "--app-surface-card": activeSurface.surfaceBg,
      "--app-surface-elevated": activeSurface.elevatedBg,
      "--app-text-primary": activeSurface.textColor,
      "--app-text-muted": activeSurface.mutedTextColor,
      "--app-border-subtle": activeSurface.borderColor,
    },
    light: {
      "--mantine-color-body": activeSurface.bodyBg,
    },
    dark: {
      "--mantine-color-body": activeSurface.bodyBg,
    },
  });
}
