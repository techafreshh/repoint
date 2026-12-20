import { useEffect, useState, type MouseEvent } from 'react';

type QrFormat = 'svg' | 'png';

/**
 * QR downloads for one link. The click is intercepted so a failed request can
 * surface a toast instead of navigating the user to a JSON error, and the
 * control reports its busy state through aria-disabled while it runs.
 */
function useQrDownloads(slug: string) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setFailed(false), 4000);
    return () => clearTimeout(timer);
  }, [failed]);

  async function download(event: MouseEvent<HTMLAnchorElement>, format: QrFormat): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/links/${encodeURIComponent(slug)}/qr.${format}`, {
        credentials: 'same-origin',
      });
      if (!response.ok) {
        setFailed(true);
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${slug}-qr.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return { busy, failed, download };
}

const CONTROL =
  'inline-flex h-8 sm:h-7 items-center justify-center gap-1 rounded-control border border-border bg-surface px-2.5 text-[13px]/[16px] font-medium whitespace-nowrap text-muted transition-colors duration-150 ease-out hover:border-border-strong hover:text-ink motion-reduce:transition-none';

export function QrActions({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const { busy, failed, download } = useQrDownloads(slug);

  const control = (format: QrFormat) => (
    <a
      href={`/api/links/${encodeURIComponent(slug)}/qr.${format}`}
      download={`${slug}-qr.${format}`}
      data-qr-download={format}
      aria-label={`Download QR code for ${slug} as ${format.toUpperCase()}`}
      aria-disabled={busy ? true : undefined}
      onClick={(event) => void download(event, format)}
      className={CONTROL}
    >
      QR {format.toUpperCase()}
    </a>
  );

  return (
    <span data-qr-actions className="relative inline-flex min-w-0 items-center gap-1">
      {compact ? (
        // Native disclosure: the stacked card scrolls, so an absolutely
        // positioned menu would be clipped.
        <details data-qr-menu className="group min-w-0">
          <summary className={`${CONTROL} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
            QR
            <svg
              className="ml-0.5 size-3.5 transition-transform duration-150 ease-out group-open:rotate-180 motion-reduce:transition-none"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <div
            data-qr-menu-panel
            className="mt-2 inline-flex w-44 max-w-full flex-col gap-1 rounded-card border border-border bg-surface p-1 shadow-menu"
          >
            {control('svg')}
            {control('png')}
          </div>
        </details>
      ) : (
        <>
          {control('svg')}
          {control('png')}
        </>
      )}
      {failed && (
        <span
          data-qr-toast
          role="status"
          className="fixed right-4 bottom-4 z-50 rounded-control border border-danger/40 bg-surface px-3 py-2 text-sm text-danger shadow-menu"
        >
          QR failed
        </span>
      )}
    </span>
  );
}
