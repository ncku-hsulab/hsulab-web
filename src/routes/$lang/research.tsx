import { createFileRoute } from "@tanstack/react-router";
import { langOf } from "../../posts/post-route";
import { messages } from "../../i18n/messages";
import { useI18n } from "../../i18n/use-i18n";
import { PublicLayout } from "../../public-layout";

export const Route = createFileRoute("/$lang/research")({
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    const title = `${t.nav.research} — HsuLab`;
    return {
      meta: [
        { title },
        { name: "description", content: t.meta.researchDescription },
        { property: "og:title", content: title },
        { property: "og:description", content: t.meta.researchDescription },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: Research,
});

function Research() {
  const { t, path } = useI18n();
  const fields = [
    [t.research.vision, t.research.visionText],
    [t.research.language, t.research.languageText],
    [t.research.cross, t.research.crossText],
  ];
  return (
    <PublicLayout current="research">
      <div className="inner-meta">{t.research.meta}</div>
      <h1>{t.nav.research}</h1>
      <ol className="research-list">
        {fields.map(([name, text], index) => (
          <li key={name}>
            <span className="research-list__number">{String(index + 1).padStart(2, "0")}</span>
            <h2>{name}</h2>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <a className="inner-more" href={path("/publications")}>
        {t.research.more} <span aria-hidden="true">↗</span>
      </a>
    </PublicLayout>
  );
}
