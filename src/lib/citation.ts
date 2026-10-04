/** Formatting shared by the post and publication citations; each feature builds its own entry. */
export const citationPublisher = "HsuLab";

/**
 * "Chao-Hsiung Hsu" → "Hsu, C.-H.". Only plain Latin names are inverted; anything else
 * (Chinese names, organisations, a single word) is kept as written rather than guessed at.
 */
export function apaName(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2 || !parts.every((part) => /^[A-Za-z][A-Za-z'.-]*$/.test(part)))
    return name.trim();
  const family = parts.pop()!;
  const initials = parts
    .map((part) =>
      part
        .split("-")
        .filter(Boolean)
        .map((piece) => `${piece[0]!.toUpperCase()}.`)
        .join("-"),
    )
    .join(" ");
  return `${family}, ${initials}`;
}

/** APA 7 author list: up to 20 names, then the first 19, an ellipsis and the last. */
export function apaAuthors(names: string[]) {
  const formatted = names.map(apaName);
  if (formatted.length <= 1) return formatted[0] ?? "";
  if (formatted.length > 20)
    return `${formatted.slice(0, 19).join(", ")}, . . . ${formatted.at(-1)}`;
  return `${formatted.slice(0, -1).join(", ")}, & ${formatted.at(-1)}`;
}

/** Escapes LaTeX specials so user text cannot break the BibTeX entry. */
export function tex(value: string) {
  return value.replace(/[\\{}&%$#_~^]/g, (char) =>
    char === "\\"
      ? "\\textbackslash{}"
      : char === "~"
        ? "\\textasciitilde{}"
        : char === "^"
          ? "\\textasciicircum{}"
          : `\\${char}`,
  );
}

/** One braced name per author keeps compound and non-Latin names intact. */
export const bibtexAuthors = (names: string[]) =>
  names.map((name) => `{${tex(name)}}`).join(" and ");

export function bibtexEntry(type: string, key: string, fields: [string, string | null][]) {
  const lines = fields
    .filter((field): field is [string, string] => Boolean(field[1]))
    .map(([name, value]) => `  ${name} = {${value}}`);
  return `@${type}{${key.replace(/[^A-Za-z0-9:-]/g, "")},\n${lines.join(",\n")}\n}`;
}
