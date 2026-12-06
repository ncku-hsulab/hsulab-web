import { Link } from "@tanstack/react-router";
import { BookOpen, Search, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { NavigationRow, Row, Section } from "@ncku-hsulab/ui/list";
import { ListToolbar } from "@ncku-hsulab/ui/list-toolbar";
import { PageHeader } from "@ncku-hsulab/ui/page-layout";
import { ViewTransition } from "@ncku-hsulab/ui/view-transition";
import { cn } from "@/lib/utils";
import { crumbsFor } from "@/features/workspace/lib/nav";
import { DOCS_TITLE } from "./config";
import { docs, docsIndex } from "./docs";

import type { DocHit } from "./search";
import { TopicView } from "./ui/topic-view";
import type { EmbedRegistry } from "./ui/doc-content";

const embeds: EmbedRegistry = {};

/** The search text outlives the page: going into a result and back keeps it. */
let query = "";
const listeners = new Set<() => void>();
function setQuery(value: string) {
  query = value;
  for (const listener of listeners) listener();
}
function useQuery() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => query,
    () => "",
  );
}

function SearchField({ value, className }: { value: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="搜尋說明"
        aria-label="搜尋說明"
        className="h-10 w-full rounded-xl border border-border bg-card pr-9 pl-9 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => setQuery("")}
          aria-label="清除搜尋"
          className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

const topicHref = (topic: string, section?: string) =>
  `/workspace/docs/${encodeURIComponent(topic)}${section ? `#${section}` : ""}`;

/** Every category as a captioned group of topic rows. */
function Catalog() {
  return (
    <>
      {docs.categories().map((category) => {
        const topics = docs.topics().filter((topic) => topic.category === category.id);
        if (topics.length === 0) return null;
        return (
          <Section key={category.id} caption={category.title}>
            {topics.map((topic) => (
              <NavigationRow
                key={topic.id}
                icon={BookOpen}
                title={topic.title}
                subtitle={topic.summary}
                href={topicHref(topic.id)}
              />
            ))}
          </Section>
        );
      })}
    </>
  );
}

function Hits({ hits }: { hits: DocHit[] }) {
  if (hits.length === 0)
    return (
      <Section label="搜尋結果">
        <Row label="沒有符合的說明" tone="muted" />
      </Section>
    );
  return (
    <Section caption={`${hits.length} 個結果`}>
      {hits.map((hit) => (
        <NavigationRow
          key={`${hit.topic}#${hit.section ?? ""}`}
          title={hit.section ? `${hit.context} › ${hit.title}` : hit.title}
          subtitle={<span className="line-clamp-2">{hit.snippet}</span>}
          href={topicHref(hit.topic, hit.section)}
        />
      ))}
    </Section>
  );
}

/** The side list's results: compact links, no group surface. */
function SideHits({ hits }: { hits: DocHit[] }) {
  if (hits.length === 0)
    return <p className="px-2.5 py-4 text-[13px] text-muted-foreground">沒有符合的說明</p>;
  return (
    <div className="grid gap-0.5">
      <p className="px-2.5 pb-1 text-[12px] text-muted-foreground" aria-live="polite">
        {hits.length} 個結果
      </p>
      {hits.map((hit) => (
        <Link
          key={`${hit.topic}#${hit.section ?? ""}`}
          to="/workspace/docs/$topic"
          params={{ topic: hit.topic }}
          hash={hit.section}
          className="rounded-lg px-2.5 py-1.5 transition-colors hover:bg-accent/60"
        >
          <span className="block text-[14px] font-medium">
            {hit.section ? `${hit.context} › ${hit.title}` : hit.title}
          </span>
          <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-muted-foreground">
            {hit.snippet}
          </span>
        </Link>
      ))}
    </div>
  );
}

/** The desktop side list: search, then every topic by category. */
function SideNav({ active, value }: { active?: string; value: string }) {
  const hits = value.trim() ? docsIndex.search(value, 20) : null;
  return (
    <nav
      aria-label={DOCS_TITLE}
      // Each history entry keeps where this list was scrolled (Back returns there).
      data-scroll-memory="docs-nav"
      className="sticky top-[calc(var(--sticky-top)+1rem)] hidden max-h-[calc(100dvh-var(--sticky-top)-6rem)] gap-4 overflow-y-auto pr-1 pb-6 lg:grid lg:content-start"
    >
      <SearchField value={value} />
      {hits ? (
        <SideHits hits={hits} />
      ) : (
        docs.categories().map((category) => (
          <div key={category.id} className="grid gap-0.5">
            <p className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground">
              {category.title}
            </p>
            {docs
              .topics()
              .filter((topic) => topic.category === category.id)
              .map((topic) => (
                <Link
                  key={topic.id}
                  to="/workspace/docs/$topic"
                  params={{ topic: topic.id }}
                  aria-current={topic.id === active ? "page" : undefined}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-[14px] transition-colors hover:bg-accent/60",
                    topic.id === active
                      ? "bg-accent font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {topic.title}
                </Link>
              ))}
          </div>
        ))
      )}
    </nav>
  );
}

/**
 * 說明 in the workspace. Desktop: the topic list stays on the left while topics change on the
 * right. Phones: the list is its own page and a topic drills in from it (the shell's back bar).
 */
export function DocsPage({ topicId, section }: { topicId?: string; section?: string }) {
  const value = useQuery();
  const topic = topicId ? docs.topic(topicId) : undefined;
  const hits = value.trim() ? docsIndex.search(value) : null;

  return (
    <>
      {topic ? (
        <PageHeader
          title={topic.title}
          info={topic.summary}
          breadcrumbs={crumbsFor("docs-topic", topic.title)}
        />
      ) : (
        <PageHeader
          title={DOCS_TITLE}
          phoneTitle="large"
          info="每個功能做什麼、怎麼用。先看快速理解，需要時再看技術細節。"
        />
      )}
      {!topic && (
        <ListToolbar
          className="lg:hidden"
          search={{ value, onChange: setQuery, placeholder: "搜尋說明" }}
        />
      )}
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[17rem_minmax(0,1fr)] xl:gap-14">
        <SideNav active={topic?.id} value={value} />
        {/* The route keeps one view for every topic (the side list stays), so the topic is a
            stage of its own: another topic rises in place. */}
        <ViewTransition viewKey={topic?.id ?? "catalog"} depth={0}>
          {topic ? (
            <TopicView topic={topic} section={section} source={docs} embeds={embeds} />
          ) : hits ? (
            <>
              <div className="lg:hidden">
                <Hits hits={hits} />
              </div>
              <div className="hidden lg:block">
                <Catalog />
              </div>
            </>
          ) : (
            <Catalog />
          )}
        </ViewTransition>
      </div>
    </>
  );
}
