import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, Button, FIELD, cx } from '../../components/ui/controls';

/**
 * Soft-deletes the link after a type-the-slug confirmation. The dialog is the
 * native element, so focus trapping and Escape come from the platform.
 */
export function DeleteLinkDialog({ slug }: { slug: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirmSlug, setConfirmSlug] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const navigate = useNavigate();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || confirmSlug !== slug) return;
    setPending(true);
    setError(null);
    try {
      await api(`/api/links/${encodeURIComponent(slug)}`, { method: 'DELETE' });
      navigate('/dashboard');
    } catch {
      setError('Delete failed - the link was not removed. Try again.');
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="danger-heading" className="min-w-0">
      <div className="rounded-card border border-danger/30 bg-surface p-5 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-6">
        <div className="min-w-0">
          <h2 id="danger-heading" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
            Danger zone
          </h2>
          <p className="mt-1 max-w-[64ch] text-sm/[22px] text-muted">
            Deleting <span className="font-mono text-ink">{slug}</span> removes it for every visitor and
            frees its active-link slot on the free plan. There is no undo.
          </p>
        </div>
        <div className="mt-4 shrink-0 sm:mt-0">
          <Button
            id="delete-open"
            type="button"
            variant="danger"
            size="lg"
            className="w-full sm:w-auto"
            aria-haspopup="dialog"
            aria-controls="delete-dialog"
            onClick={() => dialog.current?.showModal()}
          >
            Delete link
          </Button>
        </div>
      </div>

      <dialog
        id="delete-dialog"
        ref={dialog}
        data-slug={slug}
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-desc"
        className="delete-dialog m-auto w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-card border border-border bg-surface p-0 text-ink"
      >
        <form id="delete-form" onSubmit={(event) => void submit(event)} noValidate className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h2 id="delete-dialog-title" className="text-xl/[28px] font-semibold tracking-[-0.015em] text-ink">
                Delete link
              </h2>
              <p id="delete-dialog-desc" className="mt-1 text-sm/[22px] text-muted">
                This stops the short URL immediately for everyone. The target history stays on record.
              </p>
            </div>
            <Button
              id="delete-close"
              type="button"
              variant="ghost"
              className="-mt-1 size-10 shrink-0 p-0 sm:size-8"
              aria-label="Close dialog"
              onClick={() => dialog.current?.close()}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="size-4">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </Button>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
            {error && (
              <div id="delete-error" role="alert">
                <Alert tone="danger">{error}</Alert>
              </div>
            )}
            <div className="min-w-0">
              <label htmlFor="delete-confirm-slug" className="block text-sm font-medium text-ink">
                Type <span className="font-mono break-all">{slug}</span> to confirm
              </label>
              <input
                id="delete-confirm-slug"
                name="confirmSlug"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={confirmSlug}
                onChange={(event) => setConfirmSlug(event.target.value)}
                aria-describedby="delete-confirm-hint"
                className={cx('mt-1.5 font-mono', FIELD)}
              />
              <p id="delete-confirm-hint" className="mt-1.5 text-[13px]/[18px] text-muted">
                The button unlocks only on an exact match.
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-border px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            <Button id="delete-cancel" type="button" variant="secondary" className="w-full sm:w-auto" onClick={() => dialog.current?.close()}>
              Cancel
            </Button>
            <Button
              id="delete-confirm"
              type="submit"
              variant="danger"
              className="w-full sm:w-auto"
              disabled={pending || confirmSlug !== slug}
              aria-busy={pending}
            >
              Delete link
            </Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
