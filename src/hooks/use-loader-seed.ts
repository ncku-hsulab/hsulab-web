import { useState } from "react";

/**
 * Whether newer loader data should replace a page's working copy: only a source the page has
 * not taken yet, and only while nothing on the page is being edited, loaded or saved.
 */
export function shouldReseed<T>(taken: T, source: T, clean: boolean) {
  return clean && !Object.is(taken, source);
}

/**
 * A page that copies loader data into its own state takes each newer copy (a background reload
 * on revisit, a refresh after a write) while it is `clean`, and never over an unsaved edit. A
 * copy that arrives while the page is busy waits until it is clean again.
 *
 * `apply` runs during render and may only set this component's own state.
 */
export function useLoaderSeed<T>(source: T, clean: boolean, apply: (source: T) => void) {
  const [taken, setTaken] = useState(source);
  if (shouldReseed(taken, source, clean)) {
    setTaken(source);
    apply(source);
  }
}

type PagedList = { state: string; items?: readonly unknown[]; nextCursor?: unknown };

/**
 * The shown list holds more than the first page `source` brings (the reader loaded more): a
 * newer first page would drop what they scrolled to.
 */
export function extendedBeyond(listing: PagedList, source: PagedList) {
  return (
    listing.state === "ready" &&
    source.state === "ready" &&
    source.nextCursor != null &&
    (listing.items?.length ?? 0) > (source.items?.length ?? 0)
  );
}
