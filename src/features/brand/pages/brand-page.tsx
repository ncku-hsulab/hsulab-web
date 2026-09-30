import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicLayout } from "@/features/site/components/public-layout";
import { Logo } from "@/features/brand/components/logo";
import { BrandIntroPreview } from "@/features/brand/components/brand-intro-preview";
import {
  MARK_CELLS,
  MARK_LIME_CELL,
  lockupDataUri,
  type MarkTone,
} from "@/features/brand/lib/mark";
import "@/features/brand/styles/brand.css";

function Swatch({ tone, label, download }: { tone: MarkTone; label: string; download: string }) {
  return (
    <figure className={`brand-swatch brand-swatch--${tone}`}>
      <div className="brand-swatch__stage">
        <Logo tone={tone} wordmark />
      </div>
      <figcaption>
        <span>{label}</span>
        <a href={lockupDataUri(tone)} download={`hsulab-logo-on-${tone}.svg`}>
          {download} <span aria-hidden="true">↓</span>
        </a>
      </figcaption>
    </figure>
  );
}

export function BrandPage() {
  const { t } = useI18n();
  const b = t.brand;
  return (
    <PublicLayout>
      <p className="inner-meta">BRAND ASSETS / HSULAB</p>
      <h1>{b.title}</h1>
      <p className="inner-intro">{b.intro}</p>

      <section className="brand-hero" aria-label={b.turn}>
        <div className="brand-hero__motion">
          <div className="brand-hero__heading">
            <span className="brand-hero__label">{b.turn}</span>
            <p>{b.turnText}</p>
          </div>
          <BrandIntroPreview />
        </div>
        <div className="brand-hero__static">
          <div className="brand-hero__heading">
            <span className="brand-hero__label">{b.lockup}</span>
            <p>{b.lockupText}</p>
          </div>
          <Logo wordmark />
        </div>
      </section>

      <section className="brand-section" aria-labelledby="brand-variants">
        <header>
          <h2 id="brand-variants">{b.mark}</h2>
          <p>{b.markText}</p>
        </header>
        <div className="brand-grid">
          <Swatch tone="light" label={b.onLight} download={b.download} />
          <Swatch tone="dark" label={b.onDark} download={b.download} />
        </div>
      </section>

      <section className="brand-section" aria-labelledby="brand-sizes">
        <header>
          <h2 id="brand-sizes">{b.small}</h2>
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

      <section className="brand-section" aria-labelledby="brand-construction">
        <header>
          <h2 id="brand-construction">{b.construction}</h2>
          <p>{b.constructionText}</p>
        </header>
        <figure className="brand-construction">
          <svg viewBox="-12 -12 300 300" aria-hidden="true">
            {MARK_CELLS.flatMap((row, z) =>
              row.map((height, x) =>
                height ? (
                  <g key={`${x}${z}`}>
                    <rect
                      className={
                        x === MARK_LIME_CELL.x && z === MARK_LIME_CELL.z
                          ? "brand-construction__lime"
                          : "brand-construction__cell"
                      }
                      x={x * 92}
                      y={z * 92}
                      width="92"
                      height="92"
                    />
                    <text x={x * 92 + 46} y={z * 92 + 46}>
                      {height}
                    </text>
                  </g>
                ) : null,
              ),
            )}
            <path
              className="brand-construction__grid"
              d="M0 0H276V276H0ZM92 0V276M184 0V276M0 92H276M0 184H276"
            />
          </svg>
        </figure>
      </section>

      <p className="brand-hint">{b.hint}</p>
    </PublicLayout>
  );
}
