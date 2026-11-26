import { createMiddleware } from "@tanstack/react-start";

/**
 * Marks a POST server function that only reads (previews, searches: POST for the body size),
 * so it does not refresh the page's data the way writes do (see src/start.ts).
 */
export const readOnlyRequest = createMiddleware({ type: "function" }).client(({ next }) =>
  next({ context: { readOnly: true } }),
);
