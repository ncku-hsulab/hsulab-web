/** Initials stand in for a portrait: no photo is invented for anyone. */
export function initials(name: string) {
  const words = name
    // Letters and digits only: "[Lab] 王小明" reads as 小明, not "[王".
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean);
  if (!words.length) return "·";
  if (/^[\p{Script=Han}]/u.test(words[0]!)) return Array.from(words[0]!).slice(-2).join("");
  return (words[0]![0]! + (words.length > 1 ? words.at(-1)![0]! : "")).toUpperCase();
}

export function Monogram({
  name,
  size = "md",
  tip,
  src,
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  /** The member's avatar photo; initials are shown when there is none. */
  src?: string | null;
  /** Shows the name in a small tooltip on hover (the name is also in the text nearby). */
  tip?: string;
}) {
  return (
    <span
      className={src ? `monogram monogram--${size} monogram--photo` : `monogram monogram--${size}`}
      aria-hidden="true"
      data-tip={tip}
    >
      {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : initials(name)}
    </span>
  );
}
