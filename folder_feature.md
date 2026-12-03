# Folder-based media library

Condensed requirements; this file is the feature contract. Progress and next steps:
[`docs/FOLDER_FEATURE_HANDOFF.md`](docs/FOLDER_FEATURE_HANDOFF.md).

## Goal and scope

Replace the flat video library with a user-scoped nested media library. Support
folders and media through one generic item model. Ship behind a feature flag with a
reversible migration. Out of scope: sharing/collaboration, cross-user moves, OS folder
import, manual ordering, copy/duplicate, media rename, tags/comments/folder colors,
quota changes, and upload/playback/transcoding redesign.

## Product and data rules

- Each user has one immutable root, **My Library** (`parent_id = null`, depth 0).
  Create it with the account, migrate existing videos into it, and lazily repair a
  missing root on library read. Root cannot move, rename, trash, or delete.
- Library items are `folder` or `media`; media has `media_type` (`video` now).
  Folder operations must remain media-type agnostic.
- Folder names: trim Unicode whitespace; reject empty, `.`, `..`, `/`, `\`, control
  chars U+0000–001F/U+007F, and bidi overrides U+202A–202E/U+2066–2069. Allow
  emoji, RTL and non-Latin text. Max 255 Unicode code points. Compare siblings using
  trimmed NFKC + casefold. Create/rename reject duplicate active sibling names;
  move/restore auto-suffix conflicts as `Name (2)`, `Name (3)`, etc.
- Limits (server-configured and returned by capabilities): depth 20 below root;
  10,000 combined child items/folder; 5,000 folders/user; batch and selection 100.
  Contents default page 200, max 500; stable cursor includes sort key + id.
- Default sort: folders first, then Name A–Z (case-insensitive, natural numeric when
  feasible); user may toggle folders-first and choose another sort. Persist view/sort
  preferences per user, not per folder.
- Mutations are optimistic in UI, server-authoritative, transactional where
  multi-item/subtree operations apply, and rolled back on failure. Folder versions
  increment on mutation; stale versions return 409 and trigger refetch. Create/move
  accept optional idempotency keys.
- Trash is per-user and recoverable. Only trashed top-level items appear; descendants
  are hidden and restored/purged with the subtree. Retain 30 days (configurable);
  restore to original parent or root if unavailable; auto-suffix restore conflicts.
  Permanent delete is only in Trash and removes associated media assets.
- Every query derives owner from the authenticated session; never accept client
  `user_id`. Foreign/missing resources both return 404. Never permit cross-user
  moves. Mutations use standard CSRF protection.
- Folder actions must not bypass existing storage quotas.

### Data invariants

Folders: UUID/ULID id, owner, nullable parent (same owner), display/normalized name,
root flag, depth, version, timestamps, `deleted_at`/batch id, original parent/name.
Exactly one active root/user; non-root depth is parent + 1 and ≤20; active sibling
names are unique. No cycles. Trash timestamp and batch id are set/cleared together.

Media rows have `folder_id`, soft-delete timestamp/batch, original folder and version.
Each active media item belongs to one active folder owned by the same user. Trash
batches store owner, root item type/id, original parent/path, recursive count,
deleted/purge times and active/restored/purged status. Index owner/parent/deletion,
active sibling uniqueness, batch id and purge queries.

## API contract

Base `/api/library`; JSON success `{data, meta:{requestId,nextCursor?}}`, error
`{error:{code,message,field?,details?}}`. All endpoints are authenticated and
user-scoped.

| Method and path                                              | Behavior                                                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `GET /capabilities`                                          | Return configured name/depth/item/folder/batch/selection/trash limits.                                                     |
| `GET /tree?rootId=&depth=`                                   | Owner tree; default depth 2, max 20; lazy-load via rootId. Nodes include id/name/parent/depth/childCount/hasChildren.      |
| `GET /folders/{id}`; `GET /folders/{id}/path`                | Metadata/capabilities and authoritative breadcrumb path.                                                                   |
| `GET /folders/{id}/contents?sort=&direction=&cursor=&limit=` | Immediate mixed children only; stable cursor, nextCursor and total estimate.                                               |
| `POST /folders`                                              | `{parentId,name,idempotencyKey?}` → 201 folder.                                                                            |
| `PATCH /folders/{id}`                                        | `{name,version}` → renamed folder/version.                                                                                 |
| `POST /folders/{id}/move`                                    | `{targetParentId,version}` → moved folder and final name.                                                                  |
| `POST /items/batch-move`                                     | `{items:[{type,id,version?}],targetParentId,idempotencyKey?}`; atomic, ≤100; return final items and auto-rename conflicts. |
| `POST /items/batch-trash`                                    | `{items:[{type,id,version?}]}`; atomic, return batch id/count.                                                             |
| `GET /trash?cursor=&limit=`                                  | Active top-level batches with type/name/path/deletedAt/purgeAfter/itemCount.                                               |
| `POST /trash/{batchId}/restore`                              | Atomic restore; return restored item and renamed conflicts.                                                                |
| `DELETE /trash/{batchId}`; `DELETE /trash`                   | Permanent delete/empty; require `{confirm:true}`.                                                                          |
| `GET /search?q=&scope=current\|all&folderId=&cursor=&limit=` | Search folder/media names, excluding Trash; owner-scoped.                                                                  |
| `POST /media/{mediaId}/move`                                 | Optional single-media integration endpoint; batch move preferred.                                                          |

Contents use a discriminated `item_type: folder|media`; media fields are optional and
keyed by `media_type`. Error codes: `INVALID_NAME`, `NAME_TOO_LONG`,
`FOLDER_NAME_CONFLICT`, `FOLDER_NOT_FOUND`, `PARENT_NOT_FOUND`, `PARENT_DELETED`,
`FOLDER_CYCLE`, `FOLDER_DEPTH_EXCEEDED`, `FOLDER_ITEM_LIMIT_EXCEEDED`,
`FOLDER_COUNT_LIMIT_EXCEEDED`, `VERSION_CONFLICT`, `BATCH_LIMIT_EXCEEDED`,
`TARGET_AT_CAPACITY`, `TRASH_BATCH_NOT_FOUND`, `RESTORE_PARENT_MISSING`,
`RATE_LIMITED`, `UNAUTHENTICATED`, `FORBIDDEN_RESOURCE` (externally 404),
`INTERNAL_ERROR`. HTTP: 400 invalid input, 401 unauthenticated, 404 missing/foreign,
409 conflict/version, 410 purged, 422 business rule, 429 rate limited (Retry-After),
500 internal.

Rate limit: 60 mutations/user/minute; batch move 10/user/minute. Log create/rename/
move/trash/restore/purge with owner/item ids, parents and result; avoid names at info
level. Emit mutation-result, max depth/items, move duration and tree-fetch metrics.

## User experience

### Browse

- Desktop: resizable 200–360 px sidebar (240 default); 56 px toolbar; scrollable main
  area with 24 px padding. Sidebar root + lazy child tree + pinned Trash; chevron
  expands without navigation, name navigates. Main view shows immediate children.
- `/library` opens remembered last folder; deep links use `/library/folders/{id}`.
  Root redirect, browser back/forward and in-app back/forward work; moves do not add
  history. Deep-link missing/deleted/foreign folders show identical not-found state.
  Navigation clears selection. Breadcrumbs are clickable; collapse middle segments
  when needed, retaining root/current.
- Grid default: responsive folder cards (≥160 px wide) and media thumbnails (16:9,
  duration, placeholder); 16 px gaps. List rows (~40 px): Name, Type, Size, Modified;
  folder type shows item count. Immediate item count; empty label when zero.
- Sort options: name A–Z/Z–A, modified/created newest/oldest, size largest/smallest.
  Persist sort/view and folders-first preference per user. Current-folder search
  filters loaded items (200 ms debounce); global search is P1, min 2 chars, shows
  full paths and respects Trash exclusion.
- Sidebar/tree, breadcrumbs and contents need skeleton/loading, retryable errors,
  empty/not-found states. Offline banner disables mutations; cached reads are marked
  stale; reconnect refreshes.

### Create, rename, move

- New Folder: toolbar, background menu, shortcut Cmd/Ctrl+Shift+N; inside-folder
  menu and Move-dialog creation recommended. Create in current folder. Insert
  optimistic inline `Untitled Folder`, selected; Enter saves, Esc cancels. Unchanged
  blur/navigation keeps default name (suffix conflicts); failure removes temp,
  restores focus and shows server error. Update parent count/tree. Undo only while
  new folder remains empty.
- Rename: context menu or F2. Single item only; inline full selection; Enter/valid
  blur commits, Esc cancels. Do not commit during IME. Same name is a no-op. Validate
  locally and on server; sibling duplicate/server validation keeps editor open with
  inline error. Stale version exits, refetches and toasts. Update tree, breadcrumbs
  and open Move dialog. Root rename disabled with reason. Keep position until commit;
  character counter near limit.
- Move dialog: single/multi title, source path, searchable lazy folder tree, names
  and path tooltips, keyboard navigation, loading/error retry. Disable current parent,
  self/descendants, over-depth and full destinations. Create destination in dialog.
  Atomic move; invalid response keeps dialog open, no partial move. Auto-renamed
  conflict gets explanatory toast. Success stays in current folder; moved items
  disappear. Cmd/Ctrl+Shift+M opens. Undo toast lasts 10 sec.
- Cut/paste: Cmd/Ctrl+X marks selection (dimmed + banner); Cmd/Ctrl+V moves into
  current folder; Esc cancels.

### Select, menus, drag/drop

- Click selects one; Cmd/Ctrl-click toggles; Shift-click selects visual range;
  Cmd/Ctrl+A selects up to 100 and reports cap. Empty click/Esc clears. Selection
  resets on navigation. Action bar shows count, Move, Trash, Clear; mobile sticky.
  Batch rename disabled; batch operations max 100. Marquee selection is P1.
- Context menu on item/background; right-click outside selection selects item, within
  selection preserves it. Keyboard Shift+F10/Menu key; arrow/Enter/Esc; outside
  click, scroll, resize or blur closes and focus returns. Right/Left opens/closes
  submenus; unavailable actions remain visible, disabled with reason. Keep within
  viewport; max height 320 px. Single folder: Open, New Folder Inside (P1), Rename, Move,
  Cut, Trash; root's destructive/rename/move actions disabled. Media: Open/Play,
  Move, Cut, Trash + existing actions. Multi: Move N, Cut N, Trash N, Clear;
  Rename disabled. Background: New Folder, Paste, Select All, Upload if available,
  Sort and View. Trash: Restore, confirmed permanent delete.
- Desktop drag starts after 5 px or 150 ms. Drag selected group if source selected;
  otherwise select/drag source unless Cmd/Ctrl preserves selection. Preview shows
  name/count; source 40% opacity. Targets: folder card/row, sidebar tree, breadcrumb,
  root, Trash. Empty space is no-op. Reject self/descendant/current parent, depth,
  capacity and folder-on-media. Valid accent outline; invalid danger/not-allowed;
  show target label after 300 ms. Sidebar hover expands after 600 ms. Edge autoscroll
  within 48 px (4–18 px/frame). Trash drop requires 150 ms hover. Valid drop moves
  selection optimistically; failure rolls back and restores selection; outside/Esc
  cancels. Keep selection if visible; briefly pulse destination. Touch drag optional;
  500 ms long-press menu and Move dialog required.

### Trash, undo and media behavior

- Delete/Backspace, menu or Trash drop means recoverable Trash, no confirmation.
  Folder trash includes subtree/media; show only top-level entry, recursive count,
  original path, deleted date and days left. Trash badge counts batches. Restore to
  original active parent or root; restore subtree atomically and suffix conflicts.
  Stay in Trash after restore; toast offers Open. Empty Trash/permanent delete require
  explicit confirmation; >1,000 items also require typing `DELETE`. Purge batches
  idempotently after retention. Coordinate asset cleanup; surface failures.
- Media uses existing thumbnails/duration/play behavior; missing thumbnail shows
  placeholder. Media cannot contain children. Upload defaults to current folder when
  supported, otherwise root. Generic selection/move/trash/restore/search/sort code
  must not depend on video fields. New media type requires only renderer/MIME support.
- Undo (P1): in-session stack ≤20, cleared on reload; toast + Cmd/Ctrl+Z outside
  editable fields. Support move, rename (version-checked), trash/restore and empty
  folder create. Never cross users/sessions; fail clearly if original parent vanished.

### User-facing copy

Use the spec's concise messages: “Your library is empty”, “This folder is empty”,
“Trash is empty”, “Folder not found”, “Couldn't load this folder”, and “You're
offline. Changes are disabled.” Explain the 100-item cap, depth/capacity/name errors,
version conflicts, auto-renames, and destructive confirmations. Normal mutation
toasts expire after 5 sec; undo toasts after 10 sec and stay while hovered/focused.

## Keyboard, responsive, accessibility, performance

- Shortcuts: Cmd/Ctrl+A select; Esc cancel active drag/edit/dialog then selection;
  Enter open focused item; F2 rename; Delete/Backspace Trash; Cmd/Ctrl+X/V cut/paste;
  Cmd/Ctrl+Shift+N create; Cmd/Ctrl+Shift+M move; Cmd/Ctrl+Z undo; arrows/Home/End
  move focus; PageUp/Down scroll; Shift+F10/Menu opens menu. Do not intercept while
  editing input/textarea/contenteditable. Space does not open folders; media may use
  existing play/pause. On macOS use Cmd, elsewhere Ctrl.
- ≥1024 px full sidebar; 768–1023 collapsible sidebar; <768 drawer, 2-column grid,
  compact list, mobile toolbar/breadcrumb overflow, ≥44 px touch targets, selection
  mode and bottom action bar. No required hover-only actions.
- Use design tokens/dark mode and reduced-motion behavior. Visible focus; contrast
  WCAG 4.5:1 text/3:1 large and focus; selection not color-only. Tree/treeitem/group
  ARIA with roving tabindex; grid/list selection semantics; menu and modal keyboard
  focus management; labelled icon buttons; polite live announcements. Restore focus
  sensibly after mutation/navigation.
- Warm contents render <300 ms, cold <1 s for 200 items; first tree level <500 ms.
  Infinite cursor pages (200; max 500) within 400 px of bottom; virtualize >100 items;
  lazy thumbnails; debounce/abort search; 30 sec in-memory per-user cache invalidated
  on mutations; prefetch child tree 150 ms after hover/focus. Avoid drag layout
  thrash; drag preview uses portal/transform.

## Acceptance essentials

Verify migration idempotence/root/video preservation; create/rename validation,
duplicate and stale-version behavior; atomic move/trash; cycles/depth/capacity and
name-conflict suffixing; selection cap/ranges/navigation reset; drag cancellation and
invalid targets; Trash subtree/restore/fallback/permanent delete/auto-purge; keyboard-
only and screen-reader operation; foreign IDs always 404; literal safe rendering of
names; generic future media item handling. Add focused tests for each implemented
phase; do not claim acceptance from code inspection alone.

## Edge cases and defaults

- Same name/casing rename is no-op; casing-only rename is allowed if no other
  sibling conflicts. Trim before save. Emoji/RTL allowed; isolate bidi rendering.
- Deep paths truncate/collapse without losing navigation. Long names truncate but
  remain available by tooltip/input. Missing media assets do not block folder work.
- Revalidate empty-folder trash atomically if another tab adds content. Concurrent
  rename/move uses versions; refetch on conflict. Permanent delete/restore races
  resolve as one success and one clear 404/409. Restoring when original parent was
  trashed/deleted falls back to root. Deep link to Trash item is not-found.
- Focus on removed/moved item goes to next, previous, or folder heading; announce
  result. Reduced motion disables shimmer, pulse and reorder animation.
- Defaults: root name My Library; normal delete means Trash; card count immediate,
  recursive count in Trash/details; global search, marquee and touch drag P1/optional;
  retention 30 days; moving updates item only, not ancestor versions.
