# Content and member deletion

## Content, custom pages and publications

Administrators can delete draft or published content after reviewing its impact
and confirming deletion. Previous publication, old URLs, navigation and incoming
links are listed as consequences.

- Delete only the selected content record. Blog/news translations are separate
  records and remain available. Publication English fields share the selected
  publication record and are deleted with it.
- Remove the selected page from generated site navigation. Remove its owned
  author/tag/publication associations; preserve member records and other content.
- Deleting a publication removes its article-publication association rows, not
  the articles or their text. Ordinary incoming links remain unchanged and may
  return not found. External links cannot be enumerated by this preview.
- Retain publication/unpublication and deletion audit events. URL-history rows
  belong to the deleted record and are removed; deleted URLs no longer redirect.
- Require the current content version and the preview's impact key. A changed
  impact must be reviewed again. Recheck under a transaction and return a
  conflict for concurrent writes. Authorization is enforced on the server.

The impact key is a change-detection checksum, not an authorization credential.
Incoming text-link counts use conservative matching and may include incidental
text; they do not guarantee an exhaustive reference graph.

## Website members

Deleting a member is always possible. `member-purge.server.ts` removes everything that
exists only for that person in the same serializable transaction:

- bookings they requested, with every participant row, calendar entry and notification;
- their participations, own calendar entries, notifications, availability, settings,
  devices and calendar feed; invitations they sent into others' bookings move to that
  booking's organizer;
- the account binding (the person gets a new private profile at next login);
- current photos, removed from storage after commit.

Publication and post bylines become plain-text names. Groups drop the member. The audit
trail is kept. A listed member can instead be hidden, keeping all data.

This operation does not delete Portal accounts, NAS accounts, files or shared folders.

### Duplicate profiles from login

A profile created at first login is removed through the account binding: taking over its
account moves bookings, invitations, calendar entries, bylines, availability,
notifications, devices and settings to the chosen profile (the chosen profile's own
one-to-one settings win; bookings and bylines both profiles share collapse into one),
then purges the holder in one serializable transaction with `merge-account` and
`merged-away` audit entries. See `test/member-account-takeover.integration.mjs`.

## Interface

List operations belong to the card's action menu; editing remains the primary
card action. The dialog has two steps: the impact, grouped as removed, changed and
kept, then a press-and-hold (pointer, Space or Enter) confirmation. Delete triggers
are never disabled. Step changes slide and fade; reduced motion uses fades only.

## Verification

Use local PostgreSQL on `127.0.0.1:55433` and local test storage only. The related
integration suites cover authorization, selected-language retention, audit and
reference preservation, missing/stale preview keys and concurrent changes.
Full checks, production build and SSR smoke are required before publication.
Actual production deletion requires an explicit operator action; no production
content is removed during development or validation.
