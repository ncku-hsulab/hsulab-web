import { z } from "zod";

/** Meeting and event links open as ordinary web pages: http(s) only, never script or data. */
export const eventUrlSchema = z
  .url({ protocol: /^https?$/ })
  .max(2000)
  .nullable()
  .optional();
