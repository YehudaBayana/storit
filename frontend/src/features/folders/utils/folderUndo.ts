export interface FolderUndoEntry {
  id: number;
  expiresAt: number;
  toastId?: string;
  undo: () => Promise<void>;
}

export class FolderUndoHistory {
  private activeOwnerId: string | null = null;
  private entries: FolderUndoEntry[] = [];
  private nextId = 0;

  activate(ownerId: string | null) {
    if (ownerId === this.activeOwnerId) return;
    this.activeOwnerId = ownerId;
    this.entries = [];
  }

  add(ownerId: string, expiresAt: number, undo: () => Promise<void>): FolderUndoEntry {
    if (ownerId !== this.activeOwnerId) this.activate(ownerId);
    const entry: FolderUndoEntry = { id: ++this.nextId, expiresAt, undo };
    this.entries = [...this.entries, entry].slice(-20);
    return entry;
  }

  latest(ownerId: string | null) {
    return ownerId && ownerId === this.activeOwnerId ? (this.entries.at(-1) ?? null) : null;
  }

  consume(ownerId: string | null, entry: FolderUndoEntry) {
    if (ownerId !== this.activeOwnerId || this.entries.at(-1)?.id !== entry.id) return false;
    this.entries = this.entries.slice(0, -1);
    return true;
  }
}
