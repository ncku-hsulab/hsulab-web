import { useI18n } from "@/lib/i18n/use-i18n";
import { PublicLayout } from "@/features/site/components/public-layout";
import type { PublicOutput } from "@/features/publications/server/public-output.server";
import { OutputDetail } from "@/features/publications/components/output-detail";
import { ReadDepth } from "@/features/analytics/components/read-depth";

/** One output on its own page: the same record the dialogs show, readable by anyone. */
export function OutputPage({ output }: { output: PublicOutput | null }) {
  const { t, path } = useI18n();
  return (
    <PublicLayout current="publications">
      <a className="public-detail__back" href={path("/publications")}>
        {t.publications.back}
      </a>
      {output ? (
        <div className="output-page">
          <ReadDepth type="publication">
            <OutputDetail
              output={output}
              showOutputsLink
              title={(text) => <h1 className="output-detail__title">{text}</h1>}
            />
          </ReadDepth>
        </div>
      ) : (
        <output className="inner-empty">
          <span aria-hidden="true">○</span>
          <p>{t.publications.notFound}</p>
        </output>
      )}
    </PublicLayout>
  );
}
