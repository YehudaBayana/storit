import "@mantine/core/styles.css";
import "./globals.css";

import React from "react";
import { ColorSchemeScript, mantineHtmlProps, MantineProvider } from "@mantine/core";
import QueryProvider from "@/providers/QueryProvider";
import { ToastViewport } from "@/components/ToastViewport";
import { cssVariablesResolver, theme } from "../../theme";

export const metadata = {
  title: "Mantine Next.js template",
  description: "I am using Mantine with Next.js!",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" {...mantineHtmlProps}>
      <head>
        <ColorSchemeScript />
        <link rel="shortcut icon" href="/favicon.svg" />
        <meta
          name="viewport"
          content="minimum-scale=1, initial-scale=1, width=device-width, user-scalable=no"
        />
      </head>
      <body>
        <QueryProvider>
          <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver}>
            <ToastViewport />
            {children}
          </MantineProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
