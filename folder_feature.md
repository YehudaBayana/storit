# Folder-based media library

Condensed requirements; this file is the feature contract. Progress and next steps:
[`docs/FOLDER_FEATURE_HANDOFF.md`](docs/FOLDER_FEATURE_HANDOFF.md).

FOLDER-BASED MEDIA LIBRARY
Feature Logic & UX Requirements
Version: 1.0
Status: Ready for developer handoff
Audience: Frontend, backend, QA, product

================================================================================

1. # PURPOSE, GOALS, AND NON-GOALS

1.1 Purpose

Add a user-scoped, folder-based media library to the existing web app. Users must be
able to organize their media into nested folders using interactions modeled closely
on macOS Finder: drag and drop, context menus, inline rename, multi-select, move-to
dialogs, breadcrumbs, and a sidebar folder tree.

The current app displays all videos in one flat list. That flat list becomes the
contents of each user's root library folder after migration. The folder system must
be designed so that future media types (images, PDFs, documents, audio, etc.) can
use the same folder behavior without redesigning the folder model.

1.2 Goals

- Let users create, rename, move, nest, browse, search, and trash folders.
- Let users move existing media items into folders.
- Preserve existing flat video data and behavior during migration.
- Behave predictably under concurrent edits, invalid moves, duplicate names, and
  large folder sizes.
- Provide a macOS-like UX on desktop and a usable touch/keyboard equivalent.
- Keep all folder and media organization data strictly isolated per user.

  1.3 Non-goals for this release

- Sharing folders or media with other users.
- Public links, collaborator permissions, or team folders.
- Real-time collaborative folder editing.
- Syncing with an OS filesystem, WebDAV, or cloud drives.
- Importing an OS folder hierarchy by uploading a folder.
- Custom manual ordering of items. Default sorting is used.
- Folder colors, tags, favorites, comments, or metadata editing.
- Renaming media files. Media rename is a separate concern.
- Redesigning upload, video playback, transcoding, or video deletion flows.
- Cross-user moves. This must never be possible.
- Drag and drop from the user's OS into the browser. Upload is a separate feature.

================================================================================ 2. KEY PRODUCT DECISIONS AND ASSUMPTIONS
================================================================================

These decisions fill gaps in the original request. The developer should treat them
as requirements unless product explicitly changes them.

D1. Every user has exactly one system root folder named "My Library". - The root is created automatically at account creation and by migration. - The root cannot be renamed, moved, deleted, or trashed. - The root appears in the sidebar and as the top-level breadcrumb. - Existing flat videos are assigned to the root during migration.

D2. Folders and media items are both "library items" but have different types. - item_type: "folder" | "media" - media has media_type: "video" now; later "image", "document", "pdf", etc. - Folder operations apply to any future media type without change.

D3. Folder names must be unique among non-deleted siblings under the same parent,
compared case-insensitively after Unicode normalization and trimming. - Create and rename reject duplicates with an inline validation error. - Move auto-renames conflicts using "Name (2)", "Name (3)", etc., and shows a
toast explaining the rename. This avoids blocking multi-item moves. - Media item names do not need to be unique.

D4. Deleting a folder or media item moves it to Trash. Trash is recoverable. - Trash is per user and appears in the sidebar. - Trashed top-level items and all their descendants are hidden from the library. - Auto-purge after 30 days. Users can restore or permanently delete sooner.

D5. Moving a folder into itself or any descendant is forbidden. - The API must reject it even if the UI is bypassed. - The UI must mark such targets invalid during drag and in the Move dialog.

D6. Default ordering is folders first, then media, each sorted by the selected sort. - Default sort: Name A-Z, case-insensitive, natural numeric ordering if feasible. - "Keep folders on top" is on by default and can be toggled off. - Sort and view preferences are persisted per user, not per folder, for this
release.

D7. The UI is optimistic but server-authoritative. - Mutations apply immediately in the UI and roll back on API failure. - Every mutable folder row carries a version integer for optimistic concurrency. - A version conflict returns HTTP 409 and the client refetches the affected
folder and shows a toast.

D8. All folder endpoints are user-scoped from the authenticated session. - The client never sends user_id for authorization. - Accessing another user's ID returns 404, not 403, to avoid resource leakage.

D9. Limits are enforced server-side and reflected in the UI. - Max folder name length: 255 Unicode code points after trimming. - Max nesting depth: 20 folder levels below root (root = depth 0). - Max items per folder: 10,000 combined folders + media. - Max folders per user: 5,000. - Max batch move/delete size: 100 items per request. - Max context-menu multi-select: 100 items; beyond that, show a message.
These values must be configurable server-side and returned by a capabilities
endpoint so the UI does not hard-code mismatched limits.

D10. The feature ships behind a feature flag and includes a reversible migration.

================================================================================ 3. DATA MODEL AND INVARIANTS
================================================================================

3.1 Folder table

Fields:

- id: UUID or ULID, opaque, primary key
- user_id: owner, indexed, required
- parent_id: nullable; null only for the root folder
- name: raw display name, required
- name_normalized: NFKC + casefold + trimmed, used for uniqueness
- is_root: boolean, default false
- depth: integer, root = 0, child = parent.depth + 1
- version: integer, default 1, incremented on every mutation
- created_at, updated_at: timestamps
- deleted_at: nullable timestamp
- deleted_batch_id: nullable, groups a trashed subtree
- original_parent_id: nullable, used for restore
- original_name: nullable, preserved for restore/audit if needed

Invariants:

- Exactly one row per user has is_root = true.
- Root has parent_id = null, depth = 0, name = "My Library".
- Non-root rows must have a parent_id owned by the same user.
- depth must equal parent.depth + 1 and must be <= 20.
- A non-deleted folder cannot have two non-deleted siblings with the same
  name_normalized under the same parent.
- A folder cannot be its own ancestor. Enforce with ancestry validation and a
  recursive check on move.
- deleted_at and deleted_batch_id are either both null or both set for trashed
  subtree members.

Recommended indexes:

- unique partial index on (user_id, parent_id, name_normalized)
  where deleted_at is null and parent_id is not null
- index on (user_id, parent_id, deleted_at)
- index on (user_id, deleted_at, updated_at)
- index on (deleted_batch_id)

  3.2 Media table changes

Add to the existing media/video table:

- folder_id: nullable, defaults to the user's root folder id
- deleted_at: nullable timestamp, for Trash
- deleted_batch_id: nullable
- original_folder_id: nullable, for restore
- version: integer, default 1, for move/delete concurrency if not already present

Invariants:

- folder_id must reference a non-deleted folder owned by the same user.
- A media item cannot be in two folders.
- Media deletion semantics: moving to Trash is a folder-management action. Any
  existing permanent-delete or video-processing delete flow must be reconciled so
  users do not see two different delete behaviors. Recommended: "Delete" in the
  library always means Move to Trash; permanent deletion happens only from Trash.

  3.3 Trash batch table

Fields:

- id: UUID
- user_id
- root_item_type: "folder" | "media"
- root_item_id
- original_parent_id: nullable for media originally at root
- original_path_snapshot: text, for display, e.g. "My Library / Travel / 2024"
- item_count: recursive count at deletion time
- deleted_at
- purge_after: deleted_at + 30 days
- status: "active" | "restored" | "purged"

Only the top-level trashed item is shown in the Trash list. Descendants are hidden
and restored together.

3.4 Item ordering and pagination

Because ordering is sorted rather than manual, no position column is required.
Server-side contents endpoints must support stable cursor pagination using the
current sort key plus id as a tiebreaker. Default page size 200, max 500.

================================================================================ 4. PERMISSIONS, SECURITY, AND CONCURRENCY
================================================================================

4.1 Authorization

- Every request derives user_id from the authenticated session.
- Every query filters by user_id.
- Parent folder lookup, target folder lookup, item lookup, and trash lookup must all
  verify ownership.
- Return 404 for resources that do not exist or are not owned by the current user.
- Return 410 for a resource that was permanently purged, if the client explicitly
  requests it by id.
- No endpoint may accept a target user_id.

  4.2 Input safety

- Folder names are rendered as text, never as HTML. Escape on output.
- Reject names containing "/" or "\" because they imply path semantics.
- Reject control characters U+0000 through U+001F and U+007F.
- Reject Unicode bidi override characters U+202A through U+202E and U+2066 through
  U+2069 to prevent display spoofing.
- Reject "." and ".." exactly.
- Trim leading and trailing Unicode whitespace before validation and storage.
- Allow emoji, spaces inside the name, punctuation, and non-Latin scripts.
- Enforce max 255 code points after trimming. Empty name is invalid.
- Use parameterized queries; never concatenate folder names into SQL or paths.

  4.3 CSRF and rate limiting

- Mutating endpoints require the app's standard CSRF protection.
- Rate limit per user: 60 folder mutations per minute and 10 batch moves per minute.
- Return 429 with Retry-After. The UI shows "Too many changes. Please wait a moment."

  4.4 Concurrency and idempotency

- PATCH rename and POST move require the client to send the item's current version.
- If the stored version differs, return 409 VERSION_CONFLICT with the current item.
- Batch move is atomic: either all items move or none move. On partial invalid items,
  return 422 with a per-item error list and make no changes.
- Create accepts an optional Idempotency-Key to prevent duplicate folders on retry.
- Move accepts an optional Idempotency-Key for network retries.
- All subtree mutations run in a transaction.

  4.5 Audit and observability

- Log folder create, rename, move, trash, restore, and permanent delete with
  user_id, item_id, source parent, target parent, and result code.
- Do not log folder names at info level if names may contain sensitive data; log
  hashed ids and lengths. Debug logs may include names with access controls.
- Emit metrics: folder_mutation_total by operation and result, folder_depth_max,
  folder_items_max, move_duration_ms, tree_fetch_duration_ms.

================================================================================ 5. FUNCTIONAL REQUIREMENTS
================================================================================

Priority labels: P0 = required for launch, P1 = should have, P2 = later.

FR-1 Root library and migration (P0)

- On migration, create a root folder for every existing user who lacks one.
- Set folder_id = root id for every existing video.
- The existing flat video page becomes the root folder contents view.
- No video is duplicated, moved out of the user's ownership, or renamed.
- Migration must be idempotent and re-runnable.
- Rollback: drop folder_id usage and keep the flat query as fallback.
- New users get a root folder created in the same transaction as account creation.
- If a user somehow has no root, the API lazily creates one on first library read.

FR-2 Navigation and browsing (P0)

- The library has a persistent left sidebar folder tree and a main content area.
- The sidebar shows "My Library" as root, then descendant folders.
- Sidebar folder rows have an expand/collapse chevron and a name. Clicking the name
  navigates; clicking the chevron expands/collapses without navigating.
- The tree lazy-loads children when a folder is expanded.
- The main area shows the current folder's immediate children: child folders and
  media items assigned to that folder. It does not show nested descendants.
- Double-clicking a folder opens it. Single click selects it.
- Pressing Enter on a focused folder opens it.
- Breadcrumbs at the top show the full path from "My Library" to the current folder.
  Each segment is clickable. If the path is too long, collapse middle segments into
  an overflow menu while keeping root and current visible.
- Back and forward buttons navigate folder history. Browser back/forward must work.
- Each folder has a deep-linkable URL: /library/folders/{folderId}.
- /library redirects to the user's root folder URL.
- If a deep-linked folder is missing, deleted, or not owned: show a "Folder not
  found" state with a button back to My Library. Do not reveal whether it exists.
- Navigating to a different folder clears the current selection.
- Persist last-visited folder per user and restore it on next visit to /library,
  unless the user used a deep link or pressed Back.

FR-3 Folder creation (P0)

- Entry points:
  - Toolbar "New Folder" button.
  - Context menu on empty area: "New Folder".
  - Context menu on a folder: "New Folder Inside" (optional but recommended).
  - Keyboard shortcut: Cmd+Shift+N on macOS, Ctrl+Shift+N on Windows/Linux.
  - Move dialog: "New Folder" inside the destination picker.
- Behavior:
  - Create inside the current folder by default.
  - Create a folder row/card immediately in an inline edit state with the name
    "Untitled Folder" selected.
  - User types a name, presses Enter to commit or Esc to cancel.
  - If the user navigates away or blurs with an unchanged default name, keep
    "Untitled Folder" if valid; if a sibling already has that name, auto-suffix it.
  - On commit, call the API. On success, replace the temporary item with the server
    item and keep it selected.
  - On failure, remove the temporary item, restore focus to the folder list, and show
    an error toast with the server message.
- The new folder appears in the sidebar tree if its parent is expanded and visible.
- Creating a folder increments the parent's item count and shows it optimistically.
- Newly created empty folders may be undone via the undo toast, which trashes the
  folder if it is still empty. If it is no longer empty, undo is unavailable.

FR-4 Rename (P0)

- Entry points:
  - Context menu: Rename.
  - Keyboard: F2 on Windows/Linux, Enter on a selected item on macOS when not
    opening it, or Cmd+Return. To avoid conflict with "open", the definitive
    shortcut is F2 everywhere plus context menu. Enter opens folders.
  - Clicking the name of an already-selected item after a short delay (Finder-like).
  - Double-clicking the name area of a folder card/row while selected.
- Behavior:
  - Only one item can be renamed at a time. Rename is disabled for multi-select.
  - Inline edit replaces the name with a text input containing the current name,
    fully selected.
  - Enter commits. Esc cancels and restores the previous name.
  - Blur commits if the name is valid and changed. If invalid, cancel the edit,
    restore the old name, and show a toast explaining why.
  - Do not commit while an IME composition is active.
  - Validate locally: non-empty after trim, max 255, no "/" or "\", no control
    characters, no "." or "..".
  - Check sibling duplicate locally for fast feedback, but always rely on the server.
  - On duplicate or validation error from the server, keep the input open, show an
    inline error below the field, and focus the input.
  - On version conflict, exit edit mode, refetch the folder, and show
    "This folder was changed elsewhere. The latest name is shown."
  - On success, update the name in the card/row, sidebar, breadcrumbs if the current
    folder was renamed, and the Move dialog if open.
- Renaming the root is not allowed; the context menu item is disabled with a tooltip.

FR-5 Moving items via "Move to..." dialog (P0)

- Applicable to folders and media items. Multi-select supported.
- Entry points:
  - Context menu: "Move to...".
  - Keyboard: Cmd+Shift+M / Ctrl+Shift+M.
  - Cut and paste workflow: Cmd+X / Ctrl+X marks items, then Cmd+V / Ctrl+V in the
    destination folder moves them. Esc cancels the cut state. The cut state is
    indicated by reduced opacity on the cut items and a banner "N items ready to
    move. Paste in a folder or press Esc to cancel."
- Dialog requirements:
  - Title: "Move 1 item" or "Move N items".
  - Shows a scrollable folder tree of the user's folders, starting at My Library.
  - The current parent of a single item is shown but disabled as a destination.
  - Invalid destinations for folders are disabled: the folder itself, any descendant,
    any folder that would cause depth > 20, and any folder at item capacity.
  - Search field filters the tree by folder name, showing matching folders and their
    ancestors. Matching text is highlighted.
  - Each destination row shows folder name and path tooltip.
  - "New Folder" button inside the dialog creates a folder under the currently
    highlighted destination, then selects it.
  - Primary button: "Move" disabled until a valid destination is selected.
  - Secondary: Cancel.
  - Keyboard: arrow keys navigate the tree, Enter selects/expands, Tab moves between
    search, tree, and buttons, Esc closes.
- On confirm:
  - Close the dialog, apply optimistic move, call the batch move API.
  - If a folder name conflict occurs at the destination, the server auto-renames the
    moved folder with " (2)" and returns the final name. The UI shows a toast:
    "Moved. Renamed to 'Name (2)' because a folder with that name already exists."
  - If the move fails validation, no items move; show the error and keep the dialog
    open with the invalid destination marked.
  - If the move succeeds, navigate? No. Stay in the current folder. The moved items
    disappear from the current view.
  - Show undo toast: "Moved N items. Undo" for 10 seconds.

FR-6 Drag and drop (P0 desktop, P1 touch)

- Draggable items: folder cards/rows and media cards/rows.
- Drag start:
  - Pointer must move at least 5 px or 150 ms after pointer down to distinguish from
    a click.
  - If the dragged item is part of the current selection, drag the entire selection.
  - If the dragged item is not selected, select it first and drag only it, unless
    Cmd/Ctrl is held, in which case preserve the existing selection.
  - Show a drag preview: a small stacked card with the item name and, for multi-select,
    "N items". The original items get 40% opacity.
  - Set cursor to grabbing.
- Drop targets:
  - Folder cards in grid view.
  - Folder rows in list view.
  - Sidebar folder tree rows.
  - Breadcrumb ancestor segments.
  - Sidebar "My Library" row.
  - Sidebar "Trash" row (moves to Trash).
  - Empty area of the current folder: no-op; do not show a drop highlight.
- Valid target feedback:
  - Highlight the target with a 2 px accent outline and a light accent background.
  - Show a small label "Move to {Folder Name}" near the cursor after hovering 300 ms.
- Invalid target feedback:
  - Show a not-allowed cursor and a subtle red outline.
  - Invalid targets include: the dragged folder itself, its descendants, targets that
    exceed depth, targets at capacity, and the current parent.
  - Do not allow drop. On attempted drop, show a toast with the reason.
- Hover expansion:
  - Hovering over a collapsed sidebar folder for 600 ms expands it.
  - Hovering over a collapsed folder card does not expand it, because cards do not
    show children. Hovering over a breadcrumb does not navigate.
- Auto-scroll:
  - When the pointer is within 48 px of the top or bottom edge of the main scroll
    container or sidebar, auto-scroll at a speed proportional to proximity.
- Drop:
  - On valid drop, optimistically move all dragged items, call the batch move API,
    and show an undo toast.
  - On API failure, revert the optimistic move, restore selection, and show an error.
  - After a successful drop, keep the moved items selected if they are still visible;
    otherwise clear selection.
- Cancellation:
  - Esc cancels the drag and restores opacity.
  - Dropping outside any valid target cancels without error.
- Touch:
  - Touch drag is optional for launch. Long-press 500 ms opens the context menu.
  - Provide "Move to..." as the primary touch move mechanism.
  - If touch drag is implemented, require a drag handle or a 500 ms long-press then
    drag, with the same validity rules.

FR-7 Multi-select (P0)

- Selection model:
  - Click selects one item and clears previous selection.
  - Cmd+click on macOS / Ctrl+click on Windows/Linux toggles an item.
  - Shift+click selects a contiguous range from the anchor to the clicked item in the
    current visual order.
  - Cmd+A / Ctrl+A selects all items in the current folder, up to 100. If more than
    100, select the first 100 and show "Selected 100 of N. Batch actions are limited
    to 100 items."
  - Clicking empty area clears selection.
  - Esc clears selection, unless a drag or edit is active, in which case Esc cancels
    that first.
  - Selection does not persist across folder navigation.
- Visual:
  - Selected cards/rows get accent border and tinted background.
  - A selection action bar appears above the content: "N selected", with buttons
    Move to..., Move to Trash, and Clear selection. On mobile, this bar is sticky at
    the bottom.
- Batch actions:
  - Batch move and batch trash are supported.
  - Rename is disabled for multi-select.
  - Batch operations are limited to 100 items; UI prevents selecting or acting beyond
    that for batch actions.
- Marquee selection (P1):
  - Dragging on empty background draws a selection rectangle and selects intersecting
    items. Not required for launch if time-constrained, but preferred for Finder parity.

FR-8 Context menu (P0)

- Trigger:
  - Right-click on an item opens the item context menu.
  - Right-click on empty area opens the background context menu.
  - Keyboard: Shift+F10 or the Context Menu key opens the menu for the focused item
    at the item's position.
- Selection behavior on right-click:
  - If the right-clicked item is not in the current selection, select only that item.
  - If it is in the current selection, preserve the selection and show multi-item
    actions.
- Menu behavior:
  - Closes on outside click, Esc, scroll, resize, or window blur.
  - Keyboard navigable with Up/Down, Enter to activate, Esc to close.
  - Focus returns to the originating item after close.
  - Items that are unavailable are disabled, not hidden, with a tooltip explaining why.
  - Menu is positioned within the viewport; flip above/left if needed.
  - Max height 320 px with internal scrolling for long menus.
- Single folder menu:
  - Open
  - New Folder Inside (P1)
  - Rename
  - Move to...
  - Cut
  - Move to Trash
  - Details (P2): shows name, path, created, modified, item count
- Single media menu:
  - Open / Play
  - Move to...
  - Cut
  - Move to Trash
  - Existing media actions that already exist may be appended below a separator, but
    must not conflict with folder actions.
- Multi-select menu:
  - Move N items to...
  - Cut N items
  - Move N items to Trash
  - Clear selection
  - Rename disabled
- Background menu:
  - New Folder
  - Paste (enabled only when cut/copied items are pending)
  - Select All
  - Upload videos (if upload is available in this view; otherwise omit)
  - Sort by submenu (Name, Date Modified, Date Created, Size)
  - View as submenu (Grid, List)
- Trash item menu:
  - Restore
  - Delete Permanently (with confirmation)
- Root folder menu:
  - Open
  - New Folder Inside
  - Move to... disabled
  - Rename disabled
  - Move to Trash disabled

FR-9 Trash, restore, and permanent delete (P0)

- Moving to Trash:
  - Context menu "Move to Trash", drag to Trash, or keyboard Delete/Backspace on
    selected items.
  - No confirmation modal for normal trash actions, because the action is recoverable.
  - Show an undo toast: "Moved N items to Trash. Undo" for 10 seconds.
  - Trashing a folder trashes its entire subtree and all media inside it. The Trash
    list shows only the top-level folder with a recursive item count.
  - Trashing media shows that media item in Trash.
- Trash view:
  - Sidebar item "Trash" with a count badge of active trash batches.
  - Lists top-level trashed items with name, type, original path, deleted date, and
    days remaining before auto-purge.
  - Empty state: "Trash is empty."
  - Search within Trash by name (P1).
- Restore:
  - Restores the item and its subtree to its original parent if that parent still
    exists and is not deleted.
  - If the original parent is gone, restore to My Library root.
  - If a name conflict exists at the restore destination, auto-suffix the restored
    folder name and show a toast.
  - Restoring media restores it to its original folder, or root if missing.
  - Restore is atomic per batch.
- Permanent delete:
  - Available per item and via "Empty Trash".
  - Requires a confirmation modal: "Permanently delete 'X' and its N items? This
    cannot be undone." Primary destructive button "Delete Permanently".
  - Empty Trash confirmation: "Permanently delete all N items in Trash? This cannot
    be undone."
  - Permanent delete removes database rows and triggers deletion of underlying media
    assets according to existing media deletion policy. This must be coordinated with
    the media backend so orphaned files are not left behind.
- Auto-purge:
  - A scheduled job purges batches whose purge_after has passed.
  - Purge is idempotent and logged.
  - Users cannot recover purged items.

FR-10 Views, sorting, and search (P0 for views/sort, P1 for search)

- View modes:
  - Grid: folder cards and media thumbnails. Default.
  - List: rows with columns Name, Type, Size, Date Modified. Folders show "Folder"
    and an item count instead of size.
  - Toggle in toolbar; persisted per user.
- Sorting:
  - Options: Name A-Z, Name Z-A, Date Modified newest, Date Modified oldest,
    Date Created newest, Date Created oldest, Size largest, Size smallest.
  - "Keep folders on top" toggle, default on.
  - Sorting applies within the current folder only.
  - Persist per user for this release.
- Search:
  - Search input in the toolbar filters the current folder by name as the user types,
    debounced 200 ms, client-side for the loaded page, server-side if the folder is
    paginated.
  - A toggle or secondary action "Search all folders" performs a server-side search
    across the user's library by folder and media name. Minimum 2 characters. Results
    show item name, type, and full path breadcrumb. Actions are the same as in the
    folder view.
  - Search must respect Trash exclusion and user scoping.
  - Empty search results: "No items match 'query'." with a clear-search button.
- Item counts:
  - Folder cards/rows show immediate child count, e.g. "3 items". If zero, "Empty".
  - Tooltip or Details shows recursive count (P1).

FR-11 Media items inside folders (P0)

- Existing videos appear in their assigned folder, initially root.
- Media items can be moved between folders via drag and drop, Move to..., or cut/paste.
- Media items cannot contain children. Dropping a folder onto a media item is invalid.
- Media item cards use the existing thumbnail and duration badge. If no thumbnail,
  show a video icon placeholder.
- Double-clicking or pressing Enter on a media item uses the existing open/play
  behavior. It must not navigate the folder view.
- Media context menu includes Move to... and Move to Trash. Existing media-specific
  actions may be appended.
- Media item deletion from the library means Move to Trash. If the existing app has a
  separate permanent delete, it must be reconciled as described in 3.2.
- Future media types: the UI renders a generic media card based on media_type and
  MIME type. Folder logic must not branch on video specifically.

FR-12 Undo (P1, strongly recommended)

- In-session undo stack, max 20 operations, cleared on reload.
- Supported operations: move, rename, trash, create empty folder.
- Entry points: "Undo" in the toast and Cmd+Z / Ctrl+Z when focus is not in a text
  input.
- Undo move: move items back to their original parent. If the original parent is
  gone, show an error and do not undo.
- Undo rename: revert to the previous name if the version still matches; otherwise
  show a conflict toast.
- Undo trash: restore the batch.
- Undo create: trash the folder only if it is still empty and still exists.
- Redo is out of scope.
- Undo must never cross users or sessions.

FR-13 Loading, empty, error, and offline states (P0)

- Initial load: skeleton cards/rows for the sidebar and main area, not a full-page
  spinner.
- Folder switch: keep the sidebar stable, show a subtle loading bar and skeleton for
  the main area. Do not clear the previous content until the new content is ready or
  a 150 ms delay has passed, to avoid flicker.
- Empty folder: illustration, "This folder is empty", secondary text "Drag items here
  or use Move to...", and a "New Folder" button. If at root and the user has no media,
  show "No media yet" with the existing upload CTA.
- Error loading contents: inline error panel with "Couldn't load this folder" and a
  Retry button. Preserve sidebar and breadcrumbs.
- Mutation error: toast with the server message and a Retry action where safe. Roll
  back optimistic changes.
- Offline: show a persistent banner "You're offline. Changes are disabled." Disable
  create, rename, move, and trash. Reads may use the last loaded view but must not
  claim freshness. When back online, show "Back online" and refresh the current
  folder.
- 404 folder: dedicated state with "Folder not found" and "Go to My Library".
- 403/404 for unauthorized access must look identical.

FR-14 Keyboard shortcuts (P0 where listed)

- Cmd/Ctrl+A: Select all in current folder, capped at 100.
- Esc: Cancel drag/edit/move dialog; otherwise clear selection.
- Enter: Open focused folder or media.
- F2: Rename focused item.
- Delete or Backspace: Move selected items to Trash.
- Cmd/Ctrl+X: Cut selected items.
- Cmd/Ctrl+V: Paste (move) cut items into current folder.
- Cmd/Ctrl+Shift+N: New Folder.
- Cmd/Ctrl+Shift+M: Move to... dialog.
- Cmd/Ctrl+Z: Undo last supported operation.
- Arrow keys: Move focus within grid/rows.
- Home/End: First/last item.
- Page Up/Page Down: Scroll by viewport.
- Shift+F10 or Context Menu key: Open context menu for focused item.
- Space: On a focused media item, use existing play/pause if available; otherwise
  no-op. Space must not open folders.
- Shortcuts must not fire when focus is in an input, textarea, or contenteditable.
- On macOS, use Cmd; on Windows/Linux, use Ctrl. Do not intercept browser-reserved
  shortcuts unless the app already does.

FR-15 API requirements (P0)

Base path: /api/library

Endpoints:

- GET /api/library/capabilities
  Returns limits: maxNameLength, maxDepth, maxItemsPerFolder, maxFoldersPerUser,
  maxBatchSize, maxSelectionForBatch, trashRetentionDays.
- GET /api/library/tree?rootId={id}&depth={n}
  Returns folder tree nodes with id, name, parentId, depth, childCount, hasChildren.
  Default depth 2, max depth 20. Lazy-load deeper via the same endpoint with rootId.
- GET /api/library/folders/{folderId}
  Returns folder metadata, breadcrumb array, and capabilities for that folder.
- GET /api/library/folders/{folderId}/contents?sort={key}&direction={asc|desc}&cursor={c}&limit={n}
  Returns mixed items: folders and media. Each item includes type, id, name, version,
  createdAt, updatedAt, and media-specific fields when applicable. Includes
  nextCursor and totalCountEstimate.
- POST /api/library/folders
  Body: { parentId, name, idempotencyKey? }
  Creates a folder. Returns 201 with folder.
- PATCH /api/library/folders/{folderId}
  Body: { name, version }
  Renames. Returns updated folder with incremented version.
- POST /api/library/folders/{folderId}/move
  Body: { targetParentId, version }
  Moves one folder. Returns final folder, including any auto-renamed name, and the
  target parent id.
- POST /api/library/items/batch-move
  Body: { items: [{ type: "folder"|"media", id, version? }], targetParentId, idempotencyKey? }
  Atomic batch move. Returns moved items with final names and a conflicts array for
  auto-renames. Max 100 items.
- POST /api/library/items/batch-trash
  Body: { items: [{ type, id, version? }] }
  Moves to Trash atomically. Returns trashBatchId and affected count.
- GET /api/library/trash?cursor={c}&limit={n}
  Returns active trash batches with root item summary, original path, deletedAt,
  purgeAfter, itemCount.
- POST /api/library/trash/{batchId}/restore
  Restores the batch. Returns restored root item and any auto-renamed names.
- DELETE /api/library/trash/{batchId}
  Permanently deletes the batch. Requires confirmation token or explicit
  { confirm: true } in body. Returns 204.
- DELETE /api/library/trash
  Empties all trash. Requires { confirm: true }. Returns 204.
- GET /api/library/search?q={query}&scope=current|all&folderId={id}&cursor={c}&limit={n}
  Searches folders and media by name. Scope current searches only the current folder.
- GET /api/library/folders/{folderId}/path
  Returns breadcrumb array. Useful for deep links and Move dialog.
- POST /api/library/media/{mediaId}/move
  Body: { targetFolderId, version? }
  Single media move. Batch endpoint is preferred, but this endpoint is useful for
  integrations.

Response envelope:
{
"data": { ... },
"meta": { "requestId": "...", "nextCursor": "..." }
}

Error envelope:
{
"error": {
"code": "FOLDER_NAME_CONFLICT",
"message": "A folder named 'Travel' already exists here.",
"field": "name",
"details": { "conflictingItemId": "..." }
}
}

Error codes:

- INVALID_NAME
- NAME_TOO_LONG
- FOLDER_NAME_CONFLICT
- FOLDER_NOT_FOUND
- PARENT_NOT_FOUND
- PARENT_DELETED
- FOLDER_CYCLE
- FOLDER_DEPTH_EXCEEDED
- FOLDER_ITEM_LIMIT_EXCEEDED
- FOLDER_COUNT_LIMIT_EXCEEDED
- VERSION_CONFLICT
- BATCH_LIMIT_EXCEEDED
- TARGET_AT_CAPACITY
- TRASH_BATCH_NOT_FOUND
- RESTORE_PARENT_MISSING
- RATE_LIMITED
- UNAUTHENTICATED
- FORBIDDEN_RESOURCE (use 404 externally)
- INTERNAL_ERROR

HTTP mapping:

- 400 invalid input
- 401 unauthenticated
- 404 not found or not owned
- 409 version conflict or duplicate name on create/rename
- 410 permanently purged
- 422 business rule violation (cycle, depth, capacity)
- 429 rate limited
- 500 internal

FR-16 Extensibility for future media types (P0 design requirement)

- The folder model stores only folder data. Media association is a foreign key on the
  media row.
- The contents endpoint returns a discriminated union: item_type folder | media.
- The frontend uses a registry keyed by media_type to render cards and context menus.
  Adding image/PDF/document support must only require a new renderer and MIME
  handling, not changes to folder logic.
- Move, trash, restore, selection, drag and drop, search, and sorting must operate on
  the generic item type, not on video-specific fields.
- Future upload flows must accept a target folder id and default to the currently open
  folder. For this release, if upload UI is unchanged, uploads default to root.

================================================================================ 6. UX REQUIREMENTS
================================================================================

UX-1 Layout

- Desktop layout:
  - Left sidebar: 240 px default width, resizable 200-360 px, persisted per user.
  - Top toolbar: 56 px height, contains back/forward, breadcrumbs, search, view
    toggle, sort menu, and New Folder button.
  - Main content area: scrollable, with 24 px padding, responsive grid.
  - Selection action bar appears between toolbar and content when selection > 0.
- Grid:
  - Cards have a minimum width of 160 px and grow to fill columns.
  - Folder card: folder icon, name, item count. Height approximately 140-160 px.
  - Media card: 16:9 thumbnail, duration badge bottom-right, name below, truncated
    with ellipsis and full name on hover tooltip.
  - 16 px gap between cards.
- List:
  - 40 px row height, sticky header, columns Name, Type, Size, Date Modified.
  - Folder rows show a folder icon and item count in the Type column.
  - Name column is flexible; other columns fixed and right-aligned where numeric.
- Sidebar:
  - Root row "My Library" always visible at top.
  - Trash row pinned at bottom above storage/quota area if present.
  - Indentation 16 px per level, max visual indentation with horizontal scroll for
    very deep trees.
  - Show a subtle count of child folders? No, avoid clutter. Show an expand chevron
    only when hasChildren.
- Dark mode: use existing design tokens. All new colors must be tokens, not hard-coded.

UX-2 Visual states

- Default card/row: transparent background, 1 px transparent border.
- Hover: background tint 4-6% accent or neutral, cursor pointer. Do not move layout.
- Focus-visible: 2 px focus ring with 2 px offset, visible on keyboard focus only.
- Selected: accent border 2 px and accent tint 8-12% background. Selection checkmark
  is not required; the tint and border are sufficient.
- Cut pending: 50% opacity plus a dashed outline.
- Drag source: 40% opacity. Drag preview: elevated shadow, 8 px radius, max width
  240 px, stacked appearance for multi-select.
- Drop target valid: 2 px accent outline, accent tint background, label near cursor.
- Drop target invalid: 2 px danger outline, not-allowed cursor.
- Disabled: 50% opacity, not-allowed cursor, tooltip reason.
- Folder icons: use the existing icon set if available. If not, a filled folder icon
  in accent color at 24 px for list and 48 px for grid.
- Media placeholder: neutral icon at 32 px with a subtle background.

UX-3 Context menu appearance

- Width 220-280 px depending on content.
- 8 px corner radius, 1 px border, shadow, 4 px vertical padding.
- Rows 32 px tall, 12 px horizontal padding, icon 16 px, label 14 px.
- Destructive items ("Move to Trash", "Delete Permanently") use danger color.
- Separators are 1 px lines with 4 px vertical margin.
- Disabled items remain visible with 50% opacity and tooltip.
- Submenus open to the right, flip left if insufficient space. Keyboard Right opens,
  Left closes.
- The menu must not overflow the viewport; use collision detection.

UX-4 Drag and drop feedback details

- Drag threshold: 5 px or 150 ms, whichever comes first after pointer down.
- Drag preview follows the cursor with a 12 px offset and does not block pointer
  events.
- Valid drop target highlight appears within 50 ms of entering the target.
- Invalid targets must not show the valid accent highlight. They show danger outline
  only after 100 ms hover to avoid flicker.
- Auto-scroll starts when within 48 px of the scroll container edge. Speed ramps from
  4 px/frame to 18 px/frame. Stop when pointer leaves the edge zone.
- Sidebar hover expansion delay: 600 ms. Collapse does not auto-occur.
- Dropping a folder onto a breadcrumb ancestor moves it to that ancestor. The
  breadcrumb segment gets the same valid/invalid treatment as a folder row.
- Dropping onto Trash requires the pointer to be over the Trash row for 150 ms before
  the drop is accepted, to prevent accidental trashing.
- During drag, the cursor changes: grab on start, grabbing while dragging, copy or
  move cursor over valid target, not-allowed over invalid target.
- After drop, show a brief 150 ms highlight pulse on the destination folder if it is
  visible.

UX-5 Rename interaction details

- Inline input replaces the name text, matches the name typography, and has a 1 px
  accent border and focus ring.
- The input selects the entire name, except for folders whose name ends with a known
  extension (not applicable now, but future media); for those, select the basename
  only. Folder names have no extension semantics.
- Show a character counter only when within 20 characters of the 255 limit.
- Inline error appears below the input, 12 px font, danger color, with a maximum of
  two lines.
- While renaming, the item remains in place. Do not re-sort until commit.
- After commit, if sorting by name, animate the item to its new position over 150 ms,
  or simply re-sort without animation if reduced motion is enabled.
- If the user clicks another item while editing, commit if valid, otherwise cancel
  with a toast, then perform the click action.

UX-6 Move dialog details

- Modal width 480 px, max height 70vh, centered.
- Header: "Move 1 item" / "Move N items".
- Subheader: source path, e.g. "From My Library / Travel".
- Search input with a search icon, placeholder "Find a folder".
- Tree area: 280 px min height, scrollable, with 32 px rows, indentation, chevrons,
  folder icons, and a selected-row highlight.
- Disabled destinations show a tooltip: "Can't move a folder into itself", "This
  would exceed the maximum folder depth", or "This folder is full".
- Footer: New Folder on the left, Cancel and Move on the right.
- Move button is primary and disabled until a valid destination is selected.
- On mobile, the dialog becomes a full-screen sheet with a sticky footer.
- Loading state for the tree: skeleton rows. Error state: inline retry.
- If the tree fails to load, allow retry and disable Move.

UX-7 Trash UX

- Sidebar Trash row shows a count badge of active batches. If 0, no badge.
- Trash list uses list view by default, with columns Name, Original Location, Deleted,
  Items, and row actions Restore / Delete Permanently.
- Original location is a breadcrumb-style text, truncated with tooltip.
- Days remaining shown as "29 days left" and becomes danger-colored at 3 days.
- Restore button is primary; Delete Permanently is a danger text button.
- Empty Trash is a danger button in the Trash toolbar, disabled when empty.
- Confirmation modals use explicit destructive copy and require a second click. Do
  not use a typed confirmation phrase unless the item count is very large; if the
  batch has more than 1,000 items, require typing "DELETE" to confirm.
- After restore, navigate? No. Stay in Trash and remove the restored row. Show toast
  "Restored to {path}." with an "Open" action that navigates to the destination.

UX-8 Empty, loading, and error states

- Skeleton cards: 6-12 placeholder cards matching the grid/list layout, with a subtle
  shimmer that respects reduced motion.
- Sidebar skeleton: 3-5 rows with chevrons and text bars.
- Empty folder: centered illustration or icon, 16 px title, 14 px secondary text,
  primary "New Folder" button, and secondary "Upload videos" if available.
- Empty root: "Your library is empty" with "Upload videos" primary and "New Folder"
  secondary.
- No search results: "No results for 'query'" with "Clear search".
- Error panel: neutral background, danger icon, title, explanation, Retry button.
- Toast placement: bottom center on desktop, above the bottom action bar on mobile.
  Max width 480 px, 8 px radius, auto-dismiss 5 seconds except undo toasts (10 s).
- Undo toast: message plus "Undo" text button. Do not auto-dismiss while the user is
  hovering or focused on it.

UX-9 Responsive and touch behavior

- Breakpoints:
  - > = 1024 px: full sidebar + grid/list.
  - 768-1023 px: sidebar collapsible, grid 2-4 columns.
  - < 768 px: sidebar becomes a drawer; main area full width; grid 2 columns; list
    shows Name and a compact secondary line instead of full columns.
- Mobile toolbar: back, current folder name, overflow menu. Breadcrumbs collapse into
  the overflow menu.
- Touch:
  - Tap opens a folder or media item.
  - Long-press 500 ms opens the context menu at the touch point.
  - Selection mode: a "Select" button in the toolbar toggles checkboxes on cards.
  - In selection mode, tap toggles selection; the action bar shows Move, Trash, and
    Cancel.
  - Drag and drop on touch is optional for launch; Move to... is the required path.
  - Touch targets minimum 44x44 px.
- Do not rely on hover for any required action on touch.

UX-10 Accessibility

- Use a tree pattern for the sidebar: role="tree", treeitem, group, aria-expanded,
  aria-level, aria-selected. Roving tabindex.
- Use a grid or listbox pattern for the main content depending on view mode. Each
  item exposes its name, type, and selected state.
- Context menu uses role="menu" and menuitem, with arrow-key navigation and focus
  trapping while open.
- Move dialog uses role="dialog" aria-modal="true", labelled by the title, with focus
  trapped and initial focus on the search field.
- Announce state changes via an aria-live="polite" region: "Moved 3 items to Travel",
  "Folder renamed to Photos", "2 items moved to Trash", "Restored to My Library".
- All icon-only buttons need accessible names.
- Focus must never be lost after delete, move, or rename. If the focused item
  disappears, move focus to the next item, then previous, then the folder heading.
- Color contrast: text 4.5:1, large text 3:1, focus indicators 3:1 against adjacent
  colors. Selection state must not rely on color alone; use border plus background.
- Respect prefers-reduced-motion: disable reorder animations, shimmer, and pulse;
  keep instant state changes.
- Keyboard-only users must be able to perform every action, including move via
  Move to... and cut/paste.

UX-11 Copy and microcopy

- New Folder default name: "Untitled Folder".
- Empty folder: "This folder is empty" / "Drag items here or use Move to..."
- Root empty: "Your library is empty" / "Upload a video or create a folder to get started."
- Name conflict: "A folder named '{name}' already exists here."
- Name invalid: "Enter a name without / or \ and without control characters."
- Name too long: "Folder names can be up to 255 characters."
- Depth limit: "Folders can be nested up to 20 levels deep."
- Cycle: "You can't move a folder into itself or one of its subfolders."
- Capacity: "This folder has reached its item limit."
- Move success: "Moved {n} item(s) to {folder}."
- Move auto-rename: "Moved. Renamed to '{name}' because a folder with that name already exists."
- Trash success: "Moved {n} item(s) to Trash."
- Restore success: "Restored to {path}."
- Version conflict: "This item was changed elsewhere. The latest version is shown."
- Offline: "You're offline. Changes are disabled."
- Batch limit: "You can move or delete up to 100 items at a time."
- Permanent delete: "Permanently delete '{name}' and its {n} item(s)? This cannot be undone."
- Empty trash: "Permanently delete all {n} item(s) in Trash? This cannot be undone."

UX-12 Performance requirements

- Folder contents first render within 300 ms on a warm cache and 1 s on a cold load
  for folders with 200 items, on a standard broadband connection.
- Sidebar tree first level loads within 500 ms.
- Use cursor pagination with 200 items per page; infinite scroll loads the next page
  when the user is within 400 px of the bottom.
- Virtualize grid/list when more than 100 items are rendered.
- Lazy-load media thumbnails with native lazy loading or IntersectionObserver.
- Debounce search 200 ms; abort in-flight search requests when the query changes.
- Drag operations must not cause layout thrash; use transform for the drag preview
  and avoid re-rendering the entire list on pointer move.
- Cache folder contents for 30 seconds in memory, invalidated on any mutation to that
  folder or its parent. Do not cache across users.
- Prefetch the first level of a folder's children on hover/focus in the sidebar after
  150 ms.

================================================================================ 7. ACCEPTANCE CRITERIA
================================================================================

AC-1 Migration

- Given a user with 10 existing videos and no folders, when migration runs, then the
  user has one root folder and all 10 videos have folder_id = root.
- Running migration twice does not create duplicate roots or change video ownership.
- The old flat video page shows the same 10 videos as the root folder contents.

AC-2 Create

- Given the user is in folder A, when they create a folder named "Trips", then
  "Trips" appears in A, in the sidebar under A if expanded, and the breadcrumb path
  to A remains correct.
- Given a sibling named "trips" exists, creating "Trips" shows an inline duplicate
  error and no folder is created.
- Given a name of 256 characters, creation is blocked with the length error.

AC-3 Rename

- Given a folder "Trips", when the user renames it to "Travel" and presses Enter,
  then the name updates everywhere and the server version increments.
- Given the user presses Esc during rename, the original name remains and no API call
  is made.
- Given a rename conflicts with a sibling, the input stays open with an inline error.
- Given a stale version, the UI exits edit mode, refetches, and shows the conflict
  toast.

AC-4 Move via dialog

- Given folders A, B, and B-child, when the user opens Move to... on A and selects B,
  then A becomes a child of B and A's depth and descendants' depths are correct.
- Given the user tries to move A into A or A-child, the destination is disabled and
  the API also rejects it with FOLDER_CYCLE if called directly.
- Given a destination already has a folder named "A", the moved folder becomes
  "A (2)" and a toast explains the rename.
- Given a multi-select of 3 items, all 3 move or none move; a partial failure leaves
  all items in place.

AC-5 Drag and drop

- Dragging a folder over a valid folder shows the accent highlight; dropping moves it.
- Dragging a folder over its own descendant shows the not-allowed cursor and no
  highlight; dropping does nothing except a toast.
- Dragging a selected group of 3 items moves all 3.
- Dragging to the breadcrumb root moves items to the root.
- Dragging to Trash moves items to Trash and shows an undo toast.
- Pressing Esc during drag cancels the drag and restores opacity.

AC-6 Context menu

- Right-clicking an unselected item selects it and opens its menu.
- Right-clicking an item inside a multi-selection preserves the selection and shows
  batch actions.
- Rename is disabled for multi-select and for the root.
- The menu closes on Esc, outside click, and scroll, and focus returns to the item.

AC-7 Trash and restore

- Trashing a folder with 5 descendants hides the entire subtree from the library and
  shows one Trash row with item count 5.
- Restoring the folder restores the entire subtree to the original parent.
- If the original parent was trashed, restore goes to My Library root and auto-renames
  on conflict.
- Permanent delete requires confirmation and removes the batch from Trash.
- Auto-purge removes batches after 30 days.

AC-8 Multi-select

- Cmd/Ctrl+click toggles selection; Shift+click selects a range.
- Cmd/Ctrl+A selects up to 100 items and shows the cap message if more exist.
- Navigating to another folder clears selection.
- Batch actions apply to exactly the selected items.

AC-9 Keyboard and accessibility

- A keyboard-only user can create a folder, rename it, move it via Move to..., and
  trash it without using a mouse.
- Screen reader announces selection changes, moves, renames, and trash actions.
- Focus returns to a sensible item after deletion and after closing dialogs.
- All interactive elements have visible focus indicators.

AC-10 Security

- User A cannot read, rename, move, trash, or restore User B's folders or media by
  changing ids; all such requests return 404.
- No endpoint accepts a user_id from the client for authorization.
- Folder names containing HTML or script tags render as literal text.

AC-11 Limits and errors

- Creating a 21st level folder is blocked by UI and API.
- Moving a folder whose subtree would exceed depth 20 is blocked with a clear error.
- Moving into a folder at 10,000 items is blocked with a clear error.
- A version conflict returns 409 and the UI recovers without data loss.
- Rate limiting returns 429 and the UI shows a retry message.

AC-12 Future media readiness

- The contents endpoint returns folders and media in one typed list.
- Adding a new media_type requires no changes to folder CRUD, move, trash, selection,
  or drag-and-drop code paths.
- Media cards render from a registry keyed by media_type.

================================================================================ 8. EDGE CASES
================================================================================

- Create folder while offline: button disabled; if a request is in flight and the
  network drops, roll back and show the offline toast.
- Rename to the same name with different casing: allow if no other sibling conflicts;
  update name_normalized and display name.
- Rename to the same name exactly: treat as a no-op, close the editor, do not call the
  API.
- Folder name with leading/trailing spaces: trim before validation and storage.
- Folder name that is only whitespace: invalid.
- Folder name with emoji or RTL text: allowed; render with proper direction isolation
  to avoid UI bidi issues.
- Very long names: truncate with ellipsis in cards/rows, show full name in tooltip and
  rename input.
- Deep tree: sidebar horizontal scroll or indentation cap; breadcrumbs collapse middle
  segments.
- Empty folder deleted while another tab adds an item to it: version conflict or
  server revalidation; do not lose the item. Trash is atomic and must re-check
  contents at deletion time.
- Two tabs renaming the same folder: second commit gets 409 and refetches.
- Two tabs moving the same folder to different parents: first wins; second gets 409.
- Drag item while a rename is in progress: commit or cancel the rename first; do not
  start drag from an input.
- Drop a folder onto a media item: invalid, no-op, show not-allowed cursor.
- Drop media onto a folder that is at capacity: reject with capacity toast.
- Drop folder onto itself via sidebar: invalid, no-op.
- Drag to Trash while Trash is not visible in the sidebar: auto-scroll sidebar or
  require the Trash row to be visible; do not allow invisible drop targets.
- Restore a folder whose name conflicts at destination: auto-suffix.
- Restore a folder whose original parent is permanently deleted: restore to root.
- Permanent delete while a restore is in progress: server serializes; one succeeds,
  the other gets 404/409 with a clear toast.
- Media file missing from storage but row exists: show broken thumbnail placeholder;
  do not block folder operations.
- Folder contains future media types: all operations must still work; do not assume
  video fields exist.
- User at folder limit: New Folder disabled with tooltip "Folder limit reached."
- User at batch limit: Move/Trash disabled for selections over 100; show cap message.
- Browser back after a move: history should reflect folder navigation, not item
  mutations. Do not push history entries for moves/renames.
- Deep link to a trashed folder: show Folder not found; do not reveal trash status.
- Deep link to a folder that was restored: works normally.
- Screen reader focus on an item that is moved away: move focus to the destination
  folder heading or the nearest visible item and announce the move.
- IME composition: Enter during composition must not commit rename.
- Reduced motion: no reorder or pulse animations; state changes instant.
- Very large folder: virtualized rendering must keep drag and selection stable.
- Drag preview over an iframe or video player: pointer events must still track; use a
  top-level overlay portal for the drag preview.
- Context menu near viewport edge: flip position and remain fully visible.
- Multiple rapid context-menu opens: only one menu exists at a time.

================================================================================ 9. OUT OF SCOPE / EXPLICITLY NOT REQUIRED
================================================================================

- Sharing, permissions, public links, and collaboration.
- Cross-user folder or media moves.
- Folder upload from the OS.
- Copy/duplicate of folders or media. Cut/paste is for move only.
- Custom drag-to-reorder within a folder.
- Per-folder sort/view preferences.
- Folder templates or automatic folder creation rules.
- Storage quota changes. If quotas exist, folder actions must not bypass them.
- Media rename, metadata editing, tags, ratings, comments.
- Search by media content, OCR, or transcription.
- Undo across page reloads or sessions.
- Redo.
- Offline mutation queue.
- Real-time updates across tabs. Cross-tab consistency is handled by refetch on focus
  and version conflicts, not websockets, unless already available.

================================================================================ 10. OPEN QUESTIONS / PRODUCT CONFIRMATIONS
================================================================================

These are the only items that may need a product decision before or during
development. Defaults are stated so development can proceed.

Q1. Should the root be named "My Library" or "All Media"?
Default: "My Library". It is not user-renameable.

Q2. Should normal "Delete" on media always mean Move to Trash, replacing any existing
permanent delete in the library view?
Default: yes. Permanent delete only from Trash. If the existing media backend cannot
support soft delete yet, implement Trash for folders only in phase 1 and add media
Trash in phase 2, but keep the API contract ready.

Q3. Are folder item counts immediate children or recursive?
Default: immediate children on cards/rows; recursive count in Details and Trash.

Q4. Is search across all folders required at launch?
Default: current-folder filter is P0; global search is P1. The API should be built to
support global search from day one.

Q5. Is marquee selection required at launch?
Default: P1. Shift/Cmd selection and Cmd+A are P0.

Q6. Is touch drag required at launch?
Default: no. Touch long-press context menu and Move to... are required.

Q7. What is the exact auto-purge retention?
Default: 30 days, configurable.

Q8. Should moving a folder update its updated_at and the updated_at of ancestors?
Default: update the moved folder's updated_at and version. Do not bump ancestor
versions, but do invalidate ancestor child-count caches if any.

================================================================================ 11. SUGGESTED DELIVERY PHASES
================================================================================

Phase 1 - Foundation and read path

- Data model, migration, root folder creation.
- Capabilities endpoint.
- Sidebar tree, breadcrumbs, contents endpoint, grid/list, sorting, pagination.
- Existing videos appear in root.

Phase 2 - Core mutations

- Create, rename, move via dialog, cut/paste, context menu.
- Multi-select, batch move, validation, concurrency.
- Loading/empty/error states.

Phase 3 - Drag and drop and Trash

- Desktop drag and drop with all validity rules and auto-scroll.
- Trash, restore, permanent delete, auto-purge.
- Undo toast and Cmd+Z.

Phase 4 - Polish and accessibility

- Keyboard navigation, ARIA patterns, focus management, live announcements.
- Responsive/touch context menu and selection mode.
- Performance virtualization, caching, prefetching.
- Global search, marquee selection, details panel if prioritized.

================================================================================
END OF REQUIREMENTS
================================================================================
