import { Play } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { audienceLabels } from "@/features/docs/config";
import { DocLink, DocRows } from "@/features/docs/doc-link";
import { DETAILS, QUICK, type DocTopic } from "@/features/docs/model";
import type { DocsSource } from "@/features/docs/source";
import { isTourId, type TourLauncher } from "@/features/docs/tours";
import { DocBlocks, type EmbedRegistry } from "./doc-content";

/**
 * One topic: 「快速理解」 first (a minute to read), then 「技術細節」 with its sections. A
 * section in the URL's hash scrolls into view and takes focus.
 */
export function TopicView({
  topic,
  section,
  source,
  embeds,
  tours,
}: {
  topic: DocTopic;
  section?: string;
  source: DocsSource;
  embeds: EmbedRegistry;
  tours: TourLauncher;
}) {
  useEffect(() => {
    if (!section) return;
    const element = document.getElementById(section);
    element?.scrollIntoView({ block: "start" });
    element?.focus({ preventScroll: true });
  }, [topic.id, section]);

  const available = topic.tours.filter(isTourId).filter((id) => tours.available(id));
  const related = topic.related
    .map((id) => source.topic(id))
    .filter((entry): entry is DocTopic => Boolean(entry));
  const toc = topic.sections.filter((entry) =>
    topic.details.some((b) => b.kind === "heading" && b.id === entry.id),
  );

  return (
    <article className="max-w-176 min-w-0 text-[15px] leading-relaxed text-pretty">
      <p className="text-[13px] text-muted-foreground">
        寫給{topic.audience.map((value) => audienceLabels[value]).join("、")}
        {topic.preview && " · 部分內容尚未推出"}
      </p>

      <section aria-labelledby={`${QUICK}-title`} className="mt-4">
        <h2
          id={QUICK}
          tabIndex={-1}
          className="scroll-mt-24 text-[13px] font-semibold tracking-wide text-primary outline-none"
        >
          <span id={`${QUICK}-title`}>快速理解</span>
        </h2>
        <div className="mt-2 space-y-3">
          <DocBlocks blocks={topic.quick} embeds={embeds} />
        </div>
        {available.length === 1 && available[0] && (
          <Button className="mt-5" onClick={() => tours.start(available[0]!)}>
            <Play className="size-4" aria-hidden />
            帶我做一次
          </Button>
        )}
        {available.length > 1 && (
          <div className="mt-5 grid gap-2">
            <p className="text-[13px] text-muted-foreground">帶我做一次</p>
            <div className="flex flex-wrap gap-2">
              {available.map((id) => (
                <Button key={id} variant="secondary" onClick={() => tours.start(id)}>
                  <Play className="size-4" aria-hidden />
                  {tours.label(id)}
                </Button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby={`${DETAILS}-title`} className="mt-12">
        <h2
          id={DETAILS}
          tabIndex={-1}
          className="scroll-mt-24 border-t border-border pt-6 text-[13px] font-semibold tracking-wide text-muted-foreground outline-none"
        >
          <span id={`${DETAILS}-title`}>技術細節</span>
        </h2>
        {toc.length >= 3 && (
          <nav aria-label="本頁內容" className="mt-3 flex flex-wrap gap-1.5">
            {toc.map((entry) => (
              <a
                key={entry.id}
                href={`#${entry.id}`}
                className="rounded-full bg-muted px-3 py-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
              >
                {entry.title}
              </a>
            ))}
          </nav>
        )}
        <div className="mt-2 space-y-3">
          <DocBlocks blocks={topic.details} embeds={embeds} />
        </div>
      </section>

      {related.length > 0 && (
        <div className="mt-12">
          <DocRows caption="相關說明">
            {related.map((entry) => (
              <DocLink key={entry.id} topic={entry.id} variant="row">
                {entry.title}
              </DocLink>
            ))}
          </DocRows>
        </div>
      )}
    </article>
  );
}
