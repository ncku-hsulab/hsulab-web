import { createFileRoute } from "@tanstack/react-router";
import { getPublicSearch, publicSearchSchema } from "../../public-search.functions";
import { PageLinks, SearchForm } from "../../public-search-ui";
import { PublicLayout } from "../../public-layout";
import { messages } from "../../i18n/messages";
import { useI18n } from "../../i18n/use-i18n";
import { langOf } from "../../posts/post-route";
import { UiSelect } from "../../ui-select";
import { useState } from "react";

export const Route = createFileRoute("/$lang/search")({
  validateSearch: publicSearchSchema,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getPublicSearch({ data: deps }),
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    return {
      meta: [
        { title: `${t.search.title} — HsuLab` },
        { name: "description", content: t.meta.searchDescription },
        { name: "robots", content: "noindex, follow" },
      ],
    };
  },
  component: Search,
});

function Search() {
  const { type } = Route.useSearch();
  return <SearchContent key={type} />;
}

function SearchContent() {
  const { q, type, page } = Route.useSearch();
  const [selectedType, setSelectedType] = useState<string>(type);
  const result = Route.useLoaderData();
  const { t, format, path } = useI18n();
  const typeNames = t.search.types;
  const kinds = type === "all" ? (["news", "blog", "publication", "page"] as const) : [type];

  return (
    <PublicLayout>
      <div className="inner-meta">{t.search.meta}</div>
      <h1>{t.search.title}</h1>
      <SearchForm action={path("/search")} query={q}>
        <UiSelect
          name="type"
          value={selectedType}
          onValueChange={setSelectedType}
          aria-label={t.search.scope}
          options={Object.entries(typeNames).map(([value, label]) => ({ value, label }))}
        />
      </SearchForm>
      {result.state === "unavailable" ? (
        <output className="public-search-status">{t.search.unavailable}</output>
      ) : !q ? (
        <output className="public-search-status">{t.search.prompt}</output>
      ) : result.items.length === 0 ? (
        <output className="public-search-status">{format(t.search.noMatch, { q })}</output>
      ) : (
        <>
          {kinds.map((kind) => {
            const items = result.items.filter((item) => item.kind === kind);
            if (items.length === 0) return null;
            return (
              <section key={kind} className="public-search-group" aria-label={typeNames[kind]}>
                <h2>{typeNames[kind]}</h2>
                <ul className="public-content-list">
                  {items.map((item) => (
                    <li key={item.id}>
                      <h3>
                        <a href={path(item.href)}>{item.title}</a>
                      </h3>
                      <p>{item.detail}</p>
                    </li>
                  ))}
                </ul>
                {type === "all" && result.moreKinds.includes(kind) && (
                  <a
                    className="public-search-more"
                    href={`${path("/search")}?q=${encodeURIComponent(q)}&type=${kind}`}
                  >
                    {format(t.search.more, { type: typeNames[kind] })}
                  </a>
                )}
              </section>
            );
          })}
          {type !== "all" && (
            <PageLinks
              path={path("/search")}
              query={q}
              page={page}
              hasMore={result.hasMore}
              type={type}
            />
          )}
        </>
      )}
    </PublicLayout>
  );
}
