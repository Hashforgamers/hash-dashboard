"use client";

import { cn } from "@/lib/utils";

/**
 * Inline error under a form field. Renders nothing when there is no message.
 * Pass `show={false}` to hold the message back until the field has been touched.
 */
export function FieldError({ id, message, show = true, className }: { id?: string; message?: string | null; show?: boolean; className?: string }) {
  if (!message || !show) return null;
  return (
    <p id={id} role="alert" className={cn("text-xs font-medium text-red-400", className)}>
      {message}
    </p>
  );
}

/** Spread on an Input with an error: aria-invalid (red border, see globals.css) and a link to the message. */
export function invalidProps(message: string | null | undefined, id: string, show = true) {
  const invalid = Boolean(message) && show;
  return { "aria-invalid": invalid || undefined, "aria-describedby": invalid ? id : undefined } as const;
}
