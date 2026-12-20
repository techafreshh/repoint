import { Outlet, Route, Routes } from 'react-router-dom';
import AppShell from './components/techa/app-ui/app-shell/AppShell1.js';
import { LinkDetailPage } from './features/link-detail/page';
import { DashboardPage } from './pages/dashboard';
import { DocsPage } from './pages/docs';
import { HomePage } from './pages/home';
import { LoginPage } from './pages/login';
import { PlaceholderPage } from './pages/placeholder';
import { SessionsPage } from './pages/sessions';

/** App pages use the vendored techa-ui AppShell; the marketing page owns its own. */
function ShellLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route element={<ShellLayout />}>
        <Route path="/login" element={<LoginPage />} />
        {/* Sign-in failures keep their real status at these URLs; the document explains them. */}
        <Route path="/auth/github" element={<LoginPage />} />
        <Route path="/auth/github/callback" element={<LoginPage />} />
        <Route path="/docs" element={<DocsPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/links/:slug" element={<LinkDetailPage />} />
        <Route path="/account/sessions" element={<SessionsPage />} />
        <Route path="*" element={<PlaceholderPage title="No link here" />} />
      </Route>
    </Routes>
  );
}
