import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { useI18n } from "@/lib/i18n/use-i18n";
import { CopyButton } from "@/components/copy-button";
import { track } from "@/features/analytics/lib/events";
import type { PublicOutput } from "@/features/publications/server/public-output.server";
import { doiHref } from "@/features/publications/lib/structured-data";
import {
  type CitablePaper,
  paperApa,
  paperBibtex,
  paperSource,
} from "@/features/publications/lib/citation";
import { outputAnchorPath, outputPagePath } from "@/features/publications/lib/output-links";
import { ReadDepth } from "@/features/analytics/components/read-depth";
import { memberPagePath } from "@/features/members/lib/member-links";
import { EditPencil } from "@/features/site/components/edit-pencil";
import { useAuthorClaims } from "@/features/publications/hooks/use-author-claims";

/** Only journal and conference papers get a citation; projects are not cited. */
export function citable(output: PublicOutput): CitablePaper | null {
  if (output.type !== "JOURNAL_ARTICLE" && output.type !== "CONFERENCE_PAPER") return null;
  return {
    ...output,
    type: output.type,
    doi: output.doiVerified && doiHref(output.doi) ? output.doi!.trim() : null,
  };
}

/** DOI, full text, site and code, each under its own name, then the citation copies. */
export function OutputLinks({ output }: { output: PublicOutput }) {
  const { t } = useI18n();
  const doi = output.doiVerified ? doiHref(output.doi) : null;
  const paper = citable(output);
  const links = [
    doi && { href: doi, label: t.publications.doi },
    output.fullTextUrl && { href: output.fullTextUrl, label: t.publications.fullText },
    output.projectUrl && {
      href: output.projectUrl,
      label: t.publications.projectSite.replace(" ↗", ""),
    },
    output.codeUrl && { href: output.codeUrl, label: t.publications.code },
  ].filter((link): link is { href: string; label: string } => Boolean(link));
  if (!links.length && !paper) return null;
  return (
    <div className="output-actions">
      {links.map((link) => (
        <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">
          {link.label} <span aria-hidden="true">↗</span>
        </a>
      ))}
      {paper && (
        <>
          <CopyButton
            text={() => paperApa(paper)}
            label={t.publications.copyApa}
            onCopied={() => track("share", { method: "apa" })}
          />
          <CopyButton
            text={() => paperBibtex(paper)}
            label={t.publications.copyBibtex}
            onCopied={() => track("share", { method: "bibtex" })}
            preview={`BibTeX · ${paper.title}`}
          />
        </>
      )}
    </div>
  );
}

/** Every author in order; lab members emphasised, listed members linked. */
function FullAuthors({ id, authors }: { id: string; authors: PublicOutput["authors"] }) {
  const { t, path } = useI18n();
  // Only a signed-in member asks about entries that name no lab member.
  const claims = useAuthorClaims(
    id,
    authors.some((author) => !author.labMember),
  );
  if (!authors.length) return null;
  const ready = claims.options?.state === "ready" ? claims.options : null;
  return (
    <>
      <p className="output-authors">
        <span className="sr-only">{t.publications.authorsLabel}: </span>
        {authors.map((author, index) => {
          const name = author.memberSlug ? (
            <a href={path(memberPagePath(author.memberSlug))}>{author.name}</a>
          ) : (
            author.name
          );
          return (
            <span key={`${author.name}-${index}`}>
              {index > 0 && ", "}
              {author.labMember ? <strong title={t.publications.lab}>{name}</strong> : name}
              {ready?.claimable.includes(author.position) && (
                <button
                  type="button"
                  className="output-claim"
                  disabled={claims.pending}
                  onClick={() =>
                    void claims.act({
                      action: "request",
                      position: author.position,
                      version: ready.version,
                    })
                  }
                >
                  {t.publications.claimThis}
                </button>
              )}
              {ready?.requested.includes(author.position) && (
                <>
                  {" "}
                  <span className="output-claim__status">{t.publications.claimPending}</span>
                  <button
                    type="button"
                    className="output-claim"
                    disabled={claims.pending}
                    onClick={() => void claims.act({ action: "cancel", position: author.position })}
                  >
                    {t.publications.claimCancel}
                  </button>
                </>
              )}
            </span>
          );
        })}
      </p>
      {claims.failed && (
        <p role="alert" className="output-claim__status">
          {t.publications.claimFailed}
        </p>
      )}
    </>
  );
}

/** The workspace editor for one output, for whoever may edit it. */
function OutputEdit({ id, className }: { id: string; className: string }) {
  return (
    <EditPencil
      className={className}
      targets={[{ kind: "publication", id }]}
      href={([allowed]) =>
        allowed ? `/workspace/publications?edit=${encodeURIComponent(id)}` : null
      }
    />
  );
}

/**
 * The full record of one output, shared by the member-page dialog, the outputs-page
 * dialog and the standalone output page. Only fields that exist are shown.
 */
export function OutputDetail({
  output,
  title,
  showOutputsLink,
  editInline = true,
}: {
  output: PublicOutput;
  /** The edit pencil in the meta line; the dialog shows it beside its close button. */
  editInline?: boolean;
  /** The heading element; the dialog passes its accessible title. */
  title: (text: string) => ReactNode;
  /** Offer the output's place in the lab selection (not when already there). */
  showOutputsLink: boolean;
}) {
  const { t, path } = useI18n();
  const source = paperSource(output);
  return (
    <article className="output-detail">
      <p className="output-item__meta">
        <span className="output-type">{t.publications.types[output.type]}</span>
        <span>{output.year}</span>
        {output.showcased && <span className="output-badge">{t.publications.showcased}</span>}
        {editInline && <OutputEdit id={output.id} className="output-detail__edit" />}
      </p>
      {title(output.title)}
      <FullAuthors id={output.id} authors={output.authors} />
      {(source || output.progress) && (
        <dl className="output-detail__facts">
          {source && (
            <div>
              <dt>{t.publications.source}</dt>
              <dd>{source}</dd>
            </div>
          )}
          {output.progress && (
            <div>
              <dt>{t.publications.progress}</dt>
              <dd>{output.progress}</dd>
            </div>
          )}
        </dl>
      )}
      {output.summary && (
        <section className="output-detail__section">
          <h3>{t.publications.abstract}</h3>
          <p>{output.summary}</p>
        </section>
      )}
      {output.hasContent && output.body && (
        // The output's own page text, read straight after the abstract.
        <div
          className="public-detail__body output-detail__body"
          dangerouslySetInnerHTML={{ __html: output.body }}
        />
      )}
      <OutputLinks output={output} />
      {output.posts.length > 0 && (
        <p className="output-related">
          <span className="output-related__label">{t.publications.related}</span>
          {output.posts.map((post) => (
            <a
              key={`${post.kind}:${post.slug}`}
              href={path(
                `/${post.kind === "news" ? "news" : "blogs"}/${encodeURIComponent(post.slug)}`,
              )}
            >
              <span>{post.title}</span>
              <span aria-hidden="true" className="output-related__arrow">
                →
              </span>
            </a>
          ))}
        </p>
      )}
      {showOutputsLink && output.showcased && (
        <p className="output-detail__more">
          <a href={path(outputAnchorPath(output.id))}>{t.publications.viewInOutputs}</a>
        </p>
      )}
    </article>
  );
}

/**
 * Opens an output in place: a centred dialog on wide screens, a scrolling bottom sheet on
 * phones. Titles stay real links to the output's own page, so new tabs, crawlers and
 * script-less visits still reach it. A plain click opens the dialog only for outputs without
 * page content; one with its own page text navigates there like any link (依內容決定).
 * Closing returns focus to the title that opened it, and the page never scrolls.
 */
export function useOutputDialog(outputs: readonly PublicOutput[], showOutputsLink: boolean) {
  const { t, path } = useI18n();
  // The last opened id stays set while the dialog animates out.
  const [shownId, setShownId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const output = outputs.find((entry) => entry.id === shownId) ?? null;

  const open = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    opener.current = event.currentTarget;
    setShownId(id);
    setIsOpen(true);
  };

  /** Props for a title link to the output's page: the dialog trigger, or none for a page. */
  const trigger = (target: PublicOutput) =>
    target.hasContent ? {} : { "aria-haspopup": "dialog" as const, onClick: open(target.id) };

  const dialog = (
    <Dialog.Root open={isOpen && output !== null} onOpenChange={setIsOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="output-dialog__overlay" />
        <Dialog.Content
          className="output-dialog"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            // Safari does not focus clicked links, so return focus explicitly.
            event.preventDefault();
            opener.current?.focus({ preventScroll: true });
          }}
        >
          <Dialog.Close className="output-dialog__close" aria-label={t.publications.close}>
            <X aria-hidden />
          </Dialog.Close>
          {output && <OutputEdit id={output.id} className="output-dialog__edit" />}
          {output && (
            // Most readers open publications here rather than on their own page.
            <ReadDepth type="publication" target={path(outputPagePath(output.slug))}>
              <OutputDetail
                output={output}
                editInline={false}
                showOutputsLink={showOutputsLink}
                title={(text) => (
                  <Dialog.Title className="output-detail__title">{text}</Dialog.Title>
                )}
              />
            </ReadDepth>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );

  return { trigger, dialog };
}
