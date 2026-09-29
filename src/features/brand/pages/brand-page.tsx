import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicLayout } from "@/features/site/components/public-layout";
import { Logo } from "@/features/brand/components/logo";
import {
  markDataUri,
  MARK_PATHS,
  type MarkTone,
  type MarkVariant,
} from "@/features/brand/lib/mark";
import "@/features/brand/styles/brand.css";

const HEIGHTS = [
  [2, 0, 0],
  [2, 1, 0],
  [2, 0, 1],
];

/** A tile showing one version of the logo on its background, with its file. */
function Swatch({
  tone,
  variant = "flat",
  wordmark = false,
  label,
  download,
}: {
  tone: MarkTone;
  variant?: MarkVariant;
  wordmark?: boolean;
  label: string;
  download?: string;
}) {
  const file = `hsulab-mark${variant === "lit" ? "-lit" : ""}-${tone === "dark" ? "on-dark" : "on-light"}.svg`;
  return (
    <figure className={`brand-swatch brand-swatch--${tone}`}>
      <div className="brand-swatch__stage">
        <Logo tone={tone} variant={variant} wordmark={wordmark} />
      </div>
      <figcaption>
        <span>{label}</span>
        {download && (
          <a href={markDataUri(tone, variant)} download={file}>
            {download} <span aria-hidden="true">↓</span>
          </a>
        )}
      </figcaption>
    </figure>
  );
}

/** The brand assets page: the mark, the mark with its wordmark, small sizes and construction. */
export function BrandPage() {
  const { t } = useI18n();
  const b = t.brand;
  return (
    <PublicLayout>
      <p className="inner-meta">BRAND ASSETS / HSULAB</p>
      <h1>{b.title}</h1>
      <p className="inner-intro">{b.intro}</p>

      <section className="brand-section" aria-labelledby="brand-mark">
        <header>
          <h2 id="brand-mark">{b.mark}</h2>
          <p>{b.markText}</p>
        </header>
        <div className="brand-grid">
          <Swatch tone="light" label={b.onLight} download={b.download} />
          <Swatch tone="dark" label={b.onDark} download={b.download} />
        </div>
      </section>

      <section className="brand-section" aria-labelledby="brand-lockup">
        <header>
          <h2 id="brand-lockup">{b.lockup}</h2>
          <p>{b.lockupText}</p>
        </header>
        <div className="brand-grid">
          <Swatch tone="light" wordmark label={b.onLight} />
          <Swatch tone="dark" wordmark label={b.onDark} />
        </div>
      </section>

      <section className="brand-section" aria-labelledby="brand-small">
        <header>
          <h2 id="brand-small">{b.small}</h2>
          <p>{b.smallText}</p>
        </header>
        <div className="brand-sizes">
          {[16, 24, 32, 48].map((size) => (
            <figure key={size}>
              <Logo size={size} />
              <figcaption>{size}px</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="brand-section" aria-labelledby="brand-lit">
        <header>
          <h2 id="brand-lit">{b.lit}</h2>
          <p>{b.litText}</p>
        </header>
        <div className="brand-grid">
          <Swatch tone="light" variant="lit" label={b.onLight} download={b.download} />
          <Swatch tone="dark" variant="lit" label={b.onDark} download={b.download} />
        </div>
      </section>

      <section className="brand-section" aria-labelledby="brand-construction">
        <header>
          <h2 id="brand-construction">{b.construction}</h2>
          <p>{b.constructionText}</p>
        </header>
        <figure className="brand-construction">
          <svg viewBox="-12 -12 300 300" aria-hidden="true">
            <path
              className="brand-construction__mark"
              d={`${MARK_PATHS.stem}${MARK_PATHS.lower}`}
            />
            <path className="brand-construction__accent" d={MARK_PATHS.accent} />
            <path
              className="brand-construction__grid"
              d="M0 0H276V276H0ZM92 0V276M184 0V276M0 92H276M0 184H276"
            />
            {HEIGHTS.flatMap((row, y) =>
              row.map((height, x) => (
                <text key={`${x}${y}`} x={x * 92 + 46} y={y * 92 + 46}>
                  {height}
                </text>
              )),
            )}
          </svg>
        </figure>
      </section>

      <p className="brand-hint">{b.hint}</p>
    </PublicLayout>
  );
}
