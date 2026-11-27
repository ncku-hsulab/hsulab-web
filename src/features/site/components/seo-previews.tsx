import type { SiteLocale } from "@/lib/i18n/locales";

/** "hsulab.net" from the public origin, or this page's host when none is configured. */
export function displayHost(origin: string | null) {
  try {
    return new URL(origin ?? window.location.origin).host;
  } catch {
    return "hsulab.net";
  }
}

/**
 * A Google result as it is usually drawn: site line, blue title on one line, description
 * clamped to two lines. Only an approximation; Google may rewrite either.
 */
export function SearchPreview({
  host,
  locale,
  title,
  description,
}: {
  host: string;
  locale: SiteLocale;
  title: string;
  description: string;
}) {
  return (
    <figure className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
      <figcaption className="px-1 text-[12px] font-medium text-muted-foreground">
        搜尋結果預覽
      </figcaption>
      <div
        lang={locale === "en" ? "en" : "zh-Hant"}
        className="max-w-xl rounded-2xl bg-white px-4 py-3.5 font-[Arial,sans-serif] text-[#202124]"
      >
        <p className="truncate text-[12px] text-[#4d5156]">
          {host} › {locale}
        </p>
        <p className="mt-0.5 truncate text-[19px] leading-snug text-[#1a0dab]">{title || " "}</p>
        <p className="mt-1 line-clamp-2 text-[14px] leading-[1.58] text-[#4d5156]">{description}</p>
      </div>
    </figure>
  );
}

/** A link preview card as chat apps and social sites draw it: image, then text. */
export function ShareCardPreview({
  host,
  imageUrl,
  title,
  description,
}: {
  host: string;
  imageUrl: string;
  title: string;
  description: string;
}) {
  return (
    <figure className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
      <figcaption className="px-1 text-[12px] font-medium text-muted-foreground">
        分享連結預覽
      </figcaption>
      <div className="max-w-md overflow-hidden rounded-2xl bg-card shadow-soft">
        <img
          src={imageUrl}
          alt=""
          width={1200}
          height={630}
          className="aspect-[1200/630] h-auto w-full bg-muted object-cover"
        />
        <div className="grid gap-0.5 px-3.5 py-3">
          <p className="truncate text-[11px] tracking-wide text-muted-foreground uppercase">
            {host}
          </p>
          <p className="line-clamp-2 text-[15px] leading-snug font-semibold">{title}</p>
          <p className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
    </figure>
  );
}
