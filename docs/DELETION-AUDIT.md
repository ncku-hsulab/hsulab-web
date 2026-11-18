# Content and member deletion

## Content, custom pages and publications

Administrators can delete draft or published content after reviewing its impact
and confirming deletion. Previous publication, old URLs, navigation and incoming
links are warnings, not permanent deletion blockers.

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

The member wizard offers public-directory hiding without changing the linked
Portal account. Permanent deletion is available for an unused, unlinked member.
Central-account binding/history, authorship, booking/calendar/notification
relations and registered current photos remain blockers. A member's group and
historical photo audit entries are retained and do not themselves block deletion.

This operation does not delete Portal accounts, NAS accounts, files or shared
folders. It does not silently remove authorship or booking history. Current
photos must be removed using the existing photo editor before deleting a member.

### Duplicate profiles from login

A profile created at first login is removed through the account binding instead of
deletion: taking over its account moves bookings, invitations, availability,
notifications, devices and calendar/notification settings to the chosen profile
(the chosen profile's own one-to-one settings win), then deletes it in one
serializable transaction with `merge-account` and `merged-away` audit entries.
Listing, authorship, photos or a booking shared by both profiles block the
takeover. See `test/member-account-takeover.integration.mjs`.

## Interface

List operations belong to the card's action menu; editing remains the primary
card action. The confirmation uses the existing application dialog, spacing,
controls and focus behavior. It shows relevant consequences in plain language,
without exposing internal version numbers or a zero-filled diagnostic table.

## Verification

Use local PostgreSQL on `127.0.0.1:55433` and local test storage only. The related
integration suites cover authorization, selected-language retention, audit and
reference preservation, missing/stale preview keys and concurrent changes.
Full checks, production build and SSR smoke are required before publication.
Actual production deletion requires an explicit operator action; no production
content is removed during development or validation.
