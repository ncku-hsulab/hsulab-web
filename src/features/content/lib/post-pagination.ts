import { z } from "zod";

export const pageSize = 12;
export const postPageNumber = z.coerce
  .number()
  .int()
  .min(1)
  .max(Math.floor(Number.MAX_SAFE_INTEGER / pageSize));
