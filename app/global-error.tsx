"use client";

import "./globals.css";
import { ErrorScreen } from "@/components/errors/error-screen";

export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <ErrorScreen {...props} />
      </body>
    </html>
  );
}
