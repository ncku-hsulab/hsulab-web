/**
 * A same-site path to return to after signing in, else the workspace. Refuses `//host`,
 * any backslash (browsers read `/\host` as `//host`), control characters (URL parsing drops
 * tabs and newlines, so `/\t/host` becomes `//host`) and overlong values.
 */
export function safeReturnPath(path: unknown): string {
  if (
    typeof path !== "string" ||
    !path ||
    path.length > 2048 ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    /[\\\p{Cc}]/u.test(path)
  )
    return "/workspace";
  return path;
}
