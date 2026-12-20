import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { Alert, Button, Card } from '../../components/ui/controls';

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
    <section aria-labelledby="danger-heading" className="min-w-0 max-w-[720px]">
      <Card className="border-[oklch(60%_0.236_26)]/40 p-5 sm:p-6">
        <h2 id="danger-heading" className="text-[20px]/[24px] font-[450] tracking-[-0.015em]">Danger zone</h2>
        <p className="mt-1 max-w-[60ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          Deleting <span className="font-mono break-all text-neutral-900 dark:text-neutral-100">{slug}</span>{' '}
          removes it for every visitor and frees its active-link slot on the free plan. There is no undo.
        </p>
        <Button
          id="delete-open"
          type="button"
          variant="danger"
          size="lg"
          className="mt-4 w-full sm:w-auto"
          aria-haspopup="dialog"
          aria-controls="delete-dialog"
          onClick={() => dialog.current?.showModal()}
        >
          Delete link
        </Button>
      </Card>

      <dialog
        id="delete-dialog"
        ref={dialog}
        data-slug={slug}
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-desc"
        className="m-auto w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-[var(--rb-r-lg,10px)] border border-neutral-900/10 bg-white p-0 text-neutral-900 backdrop:bg-black/50 dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100"
      >
        <form id="delete-form" onSubmit={(event) => void submit(event)} noValidate className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-neutral-900/8 p-5 dark:border-neutral-100/8">
            <div className="min-w-0">
              <h2 id="delete-dialog-title" className="text-[20px]/[24px] font-[450] tracking-[-0.015em]">Delete link</h2>
              <p id="delete-dialog-desc" className="mt-1 text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
                This stops the short URL immediately for everyone. The target history stays on record.
              </p>
            </div>
            <Button
              id="delete-close"
              type="button"
              variant="ghost"
              className="-mt-1 size-8 shrink-0 p-0"
              aria-label="Close dialog"
              onClick={() => dialog.current?.close()}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="size-4">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </Button>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
            {error && (
              <div id="delete-error" role="alert">
                <Alert tone="danger">{error}</Alert>
              </div>
            )}
            <div className="min-w-0">
              <label htmlFor="delete-confirm-slug" className="text-[14px]/[16px] font-[450]">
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
                className="mt-1.5 h-8 w-full rounded-[var(--rb-r-sm,6px)] border border-neutral-900/12 bg-white px-3 text-[14px]/[16px] text-neutral-900 shadow-[0_1px_2px_-1px_rgb(0_0_0/0.12)] focus:border-[var(--rb-accent)] focus:ring-3 focus:ring-neutral-900/8 focus:outline-none dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100"
              />
              <p id="delete-confirm-hint" className="mt-1 text-[13px]/[18px] text-neutral-900/66 dark:text-neutral-100/66">
                The button unlocks only on an exact match.
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-neutral-900/8 p-5 sm:flex-row sm:justify-end dark:border-neutral-100/8">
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
