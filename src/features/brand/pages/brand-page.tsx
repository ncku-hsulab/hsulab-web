import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicLayout } from "@/features/site/components/public-layout";
import { Logo } from "@/features/brand/components/logo";
import { LabName } from "@/features/brand/components/lab-name";
import { BrandIntroPreview } from "@/features/brand/components/brand-intro-preview";
import { MARK_CELLS, MARK_LIME_CELL, type MarkTone } from "@/features/brand/lib/mark";
import "@/features/brand/styles/brand.css";

function Downloads({ name, label }: { name: string; label: string }) {
  const { t } = useI18n();
  return (
    <span className="brand-downloads">
      {(["svg", "png"] as const).map((format) => (
        <a
          key={format}
          href={`/brand/${name}.${format}`}
          download
          aria-label={`${t.brand.download} ${label} ${format.toUpperCase()}`}
        >
          {format.toUpperCase()}
        </a>
      ))}
    </span>
  );
}

function Swatch({ tone, label, kind }: { tone: MarkTone; label: string; kind: "mark" | "lockup" }) {
  const name = `hsulab-${kind}-on-${tone}`;
  return (
    <figure className={`brand-swatch brand-swatch--${tone}`}>
      <div className={`brand-swatch__stage brand-swatch__stage--${kind}`}>
        <img
          src={`/brand/${name}.svg`}
          alt=""
          width={kind === "mark" ? 104 : 420}
          height={kind === "mark" ? 104 : 74}
          loading="lazy"
        />
      </div>
      <figcaption>
        <span>{label}</span>
        <Downloads name={name} label={`${kind} · ${label}`} />
      </figcaption>
    </figure>
  );
}

export function BrandPage() {
  const { t } = useI18n();
  const b = t.brand;
  const variants = [
    { tone: "light", label: b.onLight },
    { tone: "dark", label: b.onDark },
    { tone: "lime", label: b.onLime },
  ] as const;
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
      </section>

      <section className="brand-section" aria-labelledby="brand-name">
        <header>
          <h2 id="brand-name">{b.name}</h2>
          <p>{b.nameText}</p>
        </header>
        <div className="brand-name">
          <LabName local={t.home.fullNameLocal} />
        </div>
      </section>

      <section className="brand-section" aria-labelledby="brand-variants">
        <header>
          <h2 id="brand-variants">{b.mark}</h2>
          <p>{b.markText}</p>
        </header>
        <div className="brand-grid">
          {variants.map(({ tone, label }) => (
            <Swatch key={tone} tone={tone} label={label} kind="mark" />
          ))}
        </div>
      </section>

      <section className="brand-section" aria-labelledby="brand-lockups">
        <header>
          <h2 id="brand-lockups">{b.lockup}</h2>
          <p>{b.lockupText}</p>
        </header>
        <div className="brand-grid">
          {variants.map(({ tone, label }) => (
            <Swatch key={tone} tone={tone} label={label} kind="lockup" />
          ))}
        </div>
      </section>

      <section className="brand-section" aria-labelledby="brand-sizes">
        <header>
          <h2 id="brand-sizes">{b.small}</h2>
          <p>{b.smallText}</p>
        </header>
        <div className="brand-size-groups">
          {variants.map(({ tone, label }) => (
            <div className={`brand-swatch brand-swatch--${tone}`} key={tone}>
              <h3>{label}</h3>
              <div className="brand-sizes">
                {[16, 24, 32, 48, 64, 128, 256].map((size) => (
                  <figure key={size}>
                    <Logo size={Math.min(size, 64)} tone={tone} />
                    <figcaption>
                      {size} × {size} px
                    </figcaption>
                    <Downloads
                      name={`hsulab-icon-on-${tone}-${size}`}
                      label={`${b.small} · ${label} · ${size} px`}
                    />
                  </figure>
                ))}
              </div>
            </div>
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
                    <text
                      className={
                        x === MARK_LIME_CELL.x && z === MARK_LIME_CELL.z
                          ? "brand-construction__number--lime"
                          : undefined
                      }
                      x={x * 92 + 46}
                      y={z * 92 + 46}
                    >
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
