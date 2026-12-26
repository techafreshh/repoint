import { Outlet, Route, Routes } from 'react-router-dom';
import AppShell from './components/techa/app-ui/app-shell/AppShell1.js';
import { LinkDetailPage } from './features/link-detail/page';
import { AbuseDocPage } from './features/docs/abuse';
import { AnalyticsDocPage } from './features/docs/analytics';
import { DesignReferencePage } from './features/docs/design-reference';
import { ExportDocPage } from './features/docs/export';
import { DocsIndexPage } from './features/docs/index';
import { DocsLayout } from './features/docs/layout';
import { PrivacyDocPage } from './features/docs/privacy';
import { DashboardPage } from './pages/dashboard';
import { HomePage } from './pages/home';
import { LoginPage } from './pages/login';
import { PlaceholderPage } from './pages/placeholder';
import { SessionsPage } from './pages/sessions';

/** App pages use the vendored techa-ui AppShell; home and login own their layouts. */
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
      <Route path="/login" element={<LoginPage />} />
      {/* Sign-in failures keep their real status at these URLs; the document explains them. */}
      <Route path="/auth/github" element={<LoginPage />} />
      <Route path="/auth/github/callback" element={<LoginPage />} />
      <Route element={<ShellLayout />}>
        <Route path="/docs" element={<DocsLayout />}>
          <Route index element={<DocsIndexPage />} />
          <Route path="analytics" element={<AnalyticsDocPage />} />
          <Route path="export" element={<ExportDocPage />} />
          <Route path="privacy" element={<PrivacyDocPage />} />
          <Route path="abuse" element={<AbuseDocPage />} />
          <Route path="design" element={<DesignReferencePage />} />
        </Route>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/links/:slug" element={<LinkDetailPage />} />
        <Route path="/account/sessions" element={<SessionsPage />} />
        <Route path="*" element={<PlaceholderPage title="No link here" />} />
      </Route>
    </Routes>
  );
}
