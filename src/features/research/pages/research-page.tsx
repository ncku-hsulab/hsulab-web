import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicLayout } from "@/features/site/components/public-layout";

/** Line drawings in the same vocabulary as the homepage figure; decorative only. */
function VisionFigure() {
  return (
    <svg viewBox="0 0 320 200" aria-hidden="true">
      <path className="figure-line" d="M40 160 L100 70 L270 70 L300 160 Z" />
      <path className="figure-line figure-line--soft" d="M170 160 L185 70 M80 115 L285 115" />
      <path className="figure-line figure-line--soft" d="M185 70 L185 40 M168 160 L168 118" />
      <path className="figure-accent" d="M60 130 Q150 -10 250 120" strokeDasharray="4 6" />
      {[
        [96, 76],
        [150, 48],
        [206, 62],
      ].map(([x, y]) => (
        <rect key={`${x}`} className="figure-box" x={x! - 7} y={y! - 7} width="14" height="14" />
      ))}
      <rect className="figure-box figure-box--live" x="236" y="100" width="20" height="20" />
    </svg>
  );
}

function LanguageFigure() {
  const tokens = [30, 78, 126, 174, 222, 270];
  return (
    <svg viewBox="0 0 320 200" aria-hidden="true">
      {tokens.map((x) => (
        <rect key={x} className="figure-line" x={x - 18} y="130" width="36" height="16" rx="3" />
      ))}
      {tokens.map((x) => (
        <path
          key={`d${x}`}
          className="figure-line figure-line--soft"
          d={`M${x - 12} 160 H${x + 12} M${x - 8} 168 H${x + 6}`}
        />
      ))}
      <path
        className="figure-line figure-line--soft"
        d="M30 128 Q78 60 126 128 M78 128 Q150 30 222 128 M174 128 Q222 70 270 128"
      />
      <path className="figure-accent" d="M30 128 Q150 -20 270 128" />
      <circle className="figure-dot" cx="270" cy="128" r="4" />
    </svg>
  );
}

function CrossFigure() {
  const slices = [0, 1, 2, 3, 4, 5, 6];
  return (
    <svg viewBox="0 0 320 200" aria-hidden="true">
      {slices.map((index) => {
        const y = 40 + index * 20;
        const rx = 50 + Math.sin(((index + 0.5) / slices.length) * Math.PI) * 70;
        return (
          <ellipse
            key={index}
            className={index === 3 ? "figure-accent" : "figure-line figure-line--soft"}
            cx="160"
            cy={y}
            rx={rx}
            ry={rx * 0.22}
          />
        );
      })}
      <path className="figure-line" d="M40 100 H280 M40 96 V104 M280 96 V104" />
      <ellipse className="figure-fill" cx="160" cy="100" rx="120" ry="26" />
    </svg>
  );
}

export function ResearchPage() {
  const { t, path } = useI18n();
  const fields = [
    {
      name: t.research.vision,
      text: t.research.visionText,
      tags: t.research.visionTags,
      Figure: VisionFigure,
    },
    {
      name: t.research.language,
      text: t.research.languageText,
      tags: t.research.languageTags,
      Figure: LanguageFigure,
    },
    {
      name: t.research.cross,
      text: t.research.crossText,
      tags: t.research.crossTags,
      Figure: CrossFigure,
    },
  ];
  return (
    <PublicLayout current="research">
      <div className="inner-meta">{t.research.meta}</div>
      <h1>{t.nav.research}</h1>
      <p className="research-lede">{t.meta.researchDescription}</p>
      <nav className="research-index" aria-label={t.nav.research}>
        {fields.map((field, index) => (
          <a key={field.name} href={`#field-${index + 1}`}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            {field.name}
          </a>
        ))}
      </nav>
      <ol className="research-fields">
        {fields.map(({ name, text, tags, Figure }, index) => (
          <li key={name} id={`field-${index + 1}`} className="research-field">
            <div className="research-field__figure">
              <Figure />
            </div>
            <div className="research-field__text">
              <span className="research-field__number">{String(index + 1).padStart(2, "0")}</span>
              <h2>{name}</h2>
              <p>{text}</p>
              <p className="research-field__tags">{tags}</p>
            </div>
          </li>
        ))}
      </ol>
      <a className="research-cta" href={path("/publications")}>
        <span>{t.research.outputs}</span>
        <span className="research-cta__arrow" aria-hidden="true">
          →
        </span>
      </a>
    </PublicLayout>
  );
}
