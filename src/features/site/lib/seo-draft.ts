/** A reply acknowledges only the values present when the request began. */
export function remainingSeoEdits<T extends object>(now: Partial<T>, submitted: Partial<T>) {
  const remaining = { ...now };
  for (const key of Object.keys(submitted) as (keyof T)[]) {
    if (Object.is(now[key], submitted[key])) delete remaining[key];
  }
  return remaining;
}
