import Authentication1 from '../components/techa/app-ui/authentication/Authentication1.js';
import { useSession } from '../lib/session';

/** Boot state the server attaches to a failed sign-in (meta tag, never inline script). */
function bootLoginError(): string | null {
  const meta = document.querySelector('meta[name="repoint-state"]');
  if (!meta) return null;
  try {
    const state = JSON.parse(meta.getAttribute('content') ?? '{}') as { loginError?: string };
    return state.loginError ?? null;
  } catch {
    return null;
  }
}

/** The vendored auth card, wired to Repoint's single provider and callback errors. */
export function LoginPage() {
  const { me, loading } = useSession();
  return (
    <Authentication1
      oauthConfigured={loading ? true : (me?.oauthConfigured ?? true)}
      loginError={bootLoginError()}
    />
  );
}
