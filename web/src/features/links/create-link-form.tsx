import { useState, type FormEvent } from 'react';
import { api, ApiRequestError } from '../../api/client';
import { Alert, Button, Card, Field } from '../../components/ui/controls';
import { dateTimeInputToUtcIso } from '../../lib/format';
import { useSession } from '../../lib/session';

// Server codes are the contract; this is the only place they become copy.
const ERROR_COPY: Record<string, string> = {
  invalid_slug: 'Slug must be 3-40 characters of a-z, 0-9 and hyphens, with no leading or trailing hyphen.',
  reserved_slug: 'That slug is reserved. Pick another name.',
  slug_taken: 'That slug is already taken. Pick another name.',
  invalid_target: 'Target must be an http(s) URL of at most 2048 characters.',
  invalid_expiry: 'Expiry must be a valid UTC date and time in the future.',
  free_link_limit: 'The free plan link limit is reached. Delete a link or upgrade to create another.',
  rate_limited: 'Too many attempts. Try again later.',
};

const FIELD_FOR: Record<string, 'slug' | 'targetUrl' | 'expiresAt'> = {
  invalid_slug: 'slug',
  reserved_slug: 'slug',
  slug_taken: 'slug',
  invalid_target: 'targetUrl',
  invalid_expiry: 'expiresAt',
};

function errorNode(code: string) {
  return (
    <>
      <span className="font-mono">{code}</span> {ERROR_COPY[code] ?? 'Check this value.'}
    </>
  );
}

export function CreateLinkForm({ onCreated }: { onCreated(): void }) {
  const { me } = useSession();
  const [slug, setSlug] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<'slug' | 'targetUrl' | 'expiresAt', string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setFieldErrors({});
    setFormError(null);

    const payload: { targetUrl: string; slug?: string; expiresAt?: string } = {
      targetUrl: targetUrl.trim(),
    };
    if (slug.trim()) payload.slug = slug.trim();
    if (expiresAt) {
      const iso = dateTimeInputToUtcIso(expiresAt);
      if (!iso) {
        setFieldErrors({ expiresAt: 'invalid_expiry' });
        return;
      }
      payload.expiresAt = iso;
    }

    setPending(true);
    try {
      await api('/api/links', { method: 'POST', body: payload });
      setSlug('');
      setTargetUrl('');
      setExpiresAt('');
      onCreated();
    } catch (error) {
      const code = error instanceof ApiRequestError ? (error.body?.error ?? '') : '';
      const field = FIELD_FOR[code];
      if (field) setFieldErrors({ [field]: code });
      else setFormError(ERROR_COPY[code] ?? 'Could not create the link. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section id="create-link" aria-labelledby="create-heading" className="min-w-0 max-w-[720px]">
      <Card className="p-5 sm:p-6">
        <h2 id="create-heading" className="text-[20px]/[24px] font-[450] tracking-[-0.015em]">
          Create a link
        </h2>
        <p className="mt-1 max-w-[60ch] text-[14px]/[20px] text-neutral-900/66 dark:text-neutral-100/66">
          Pick a slug you can say out loud; the target can change later.
        </p>

        <form id="create-link-form" onSubmit={(event) => void submit(event)} noValidate className="mt-5 space-y-4">
          <input type="hidden" name="_csrf" value={me?.csrfToken ?? ''} />
          <Field
            id="slug"
            name="slug"
            label="Slug"
            optional
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value);
              setFieldErrors((current) => ({ ...current, slug: undefined }));
            }}
            autoComplete="off"
            spellCheck={false}
            placeholder="acme-demo"
            hint="3-40 characters: a-z, 0-9 and hyphens. Leave blank for a random 8-character slug."
            error={fieldErrors.slug ? errorNode(fieldErrors.slug) : undefined}
            errorId="slug-error"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="targetUrl"
              name="targetUrl"
              label="Target URL"
              type="url"
              required
              maxLength={2048}
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              placeholder="https://example.com/demo"
              value={targetUrl}
              onChange={(event) => {
                setTargetUrl(event.target.value);
                setFieldErrors((current) => ({ ...current, targetUrl: undefined }));
              }}
              hint="http(s) URL, up to 2048 characters."
              error={fieldErrors.targetUrl ? errorNode(fieldErrors.targetUrl) : undefined}
              errorId="target-error"
            />

            <Field
              id="expiresAt"
              name="expiresAt"
              label="Expiry"
              optional
              type="datetime-local"
              min={new Date().toISOString().slice(0, 16)}
              autoComplete="off"
              value={expiresAt}
              onChange={(event) => {
                setExpiresAt(event.target.value);
                setFieldErrors((current) => ({ ...current, expiresAt: undefined }));
              }}
              hint="Leave blank for a link that never expires. Times are UTC and must be in the future."
              error={fieldErrors.expiresAt ? errorNode(fieldErrors.expiresAt) : undefined}
              errorId="expires-error"
            />
          </div>

          {formError && (
            <Alert tone="danger" role="alert">
              {formError}
            </Alert>
          )}

          <Button
            id="create-submit"
            type="submit"
            variant="primary"
            size="lg"
            disabled={pending}
            aria-busy={pending}
            className="w-full sm:w-auto"
          >
            {pending ? 'Creating…' : 'Create link'}
          </Button>
        </form>
      </Card>
    </section>
  );
}
