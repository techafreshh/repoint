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
  'inline-flex h-7 items-center rounded-[var(--rb-r-sm,6px)] border border-neutral-900/12 bg-white px-2 text-[13px]/[16px] font-[450] whitespace-nowrap text-neutral-900 hover:border-neutral-900/32 dark:border-neutral-100/14 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-neutral-100/32';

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
    <span data-qr-actions className="inline-flex min-w-0 items-center gap-1">
      {compact ? (
        // Native disclosure: the stacked card scrolls, so an absolutely
        // positioned menu would be clipped.
        <details data-qr-menu className="group min-w-0">
          <summary className={`${CONTROL} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
            QR
            <svg
              className="ml-1 size-4 transition-transform duration-150 ease-out group-open:rotate-180 motion-reduce:transition-none"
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
            className="mt-2 inline-flex w-44 max-w-full flex-col gap-1 rounded-[var(--rb-r-lg,10px)] border border-neutral-900/10 bg-white p-1 dark:border-neutral-100/14 dark:bg-neutral-900"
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
          className="fixed right-4 bottom-4 z-50 rounded-[var(--rb-r-sm,6px)] border border-[oklch(60%_0.236_26)]/40 bg-white px-3 py-2 text-[13px]/[18px] text-[oklch(51%_0.18_26)] shadow-[0_12px_24px_-12px_rgb(0_0_0/0.2)] dark:bg-neutral-900 dark:text-[oklch(76%_0.14_26)]"
        >
          QR failed
        </span>
      )}
    </span>
  );
}
