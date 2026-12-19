"use client";

import { createTheme, CSSVariablesResolver } from "@mantine/core";

export const theme = createTheme({
  colors: {
    gray: [
      "#f1f3f5",
      "#e9ecef",
      "#dee2e6",
      "#ced4da",
      "#adb5bd",
      "#868e96",
      "#495057",
      "#343a40",
      "#212529",
      "#121316",
    ],
  },
  primaryColor: "gray",
});

export const cssVariablesResolver: CSSVariablesResolver = (mantineTheme) => ({
  variables: {},
  light: {
    "--mantine-color-body": mantineTheme.colors.gray[0],
  },
  dark: {},
});
