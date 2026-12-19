"use client";

import { DESIGN_TOKENS } from "./src/theme/designTokens";
import { buildCssVariablesResolver, buildMantineTheme } from "./src/theme/createAppTheme";

export const theme = buildMantineTheme(DESIGN_TOKENS.defaultMode);
export const cssVariablesResolver = buildCssVariablesResolver(DESIGN_TOKENS.defaultMode);
