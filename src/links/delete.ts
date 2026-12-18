import type { Db } from '../db/client.js';

export type DeleteLinkOutcome =
  | { status: 'deleted' }
  | { status: 'not_found' }
  | { status: 'forbidden' }
  | { status: 'gone' };

export interface DeleteLinkInput {
  slug: string;
  userId: number;
}

interface LinkStateRow {
  id: number;
  userId: number;
  deletedAt: string | null;
}

/**
 * Soft-deletes a link: the row, its target versions and its hits stay, so the
 * slug keeps answering 410 and the audit trail survives. One transaction
 * closes the race between deciding (owner? already deleted?) and writing.
 *
 * Ownership is checked before deletion state, so a stranger never learns
 * whether a slug exists, was deleted, or belongs to someone else.
 */
export function deleteLink(db: Db, input: DeleteLinkInput): DeleteLinkOutcome {
  const remove = db.transaction((): DeleteLinkOutcome => {
    const row = db
      .prepare(
        'SELECT id, user_id AS userId, deleted_at AS deletedAt FROM links WHERE slug = ? COLLATE NOCASE',
      )
      .get(input.slug) as LinkStateRow | undefined;

    if (!row) return { status: 'not_found' };
    if (row.userId !== input.userId) return { status: 'forbidden' };
    if (row.deletedAt !== null) return { status: 'gone' };

    const updated = db
      .prepare(
        `UPDATE links SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? AND deleted_at IS NULL`,
      )
      .run(row.id);
    // The row was read in this same transaction, so a missed update means it
    // is already gone; report that instead of pretending the delete happened.
    if (updated.changes !== 1) return { status: 'gone' };
    return { status: 'deleted' };
  });

  return remove();
}
