import { Route, Routes } from 'react-router-dom';
import { AppShell } from './components/app-shell';
import { LinkDetailPage } from './features/link-detail/page';
import { DashboardPage } from './pages/dashboard';
import { DocsPage } from './pages/docs';
import { HomePage } from './pages/home';
import { LoginPage } from './pages/login';
import { PlaceholderPage } from './pages/placeholder';
import { SessionsPage } from './pages/sessions';

export function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* Sign-in failures keep their real status at these URLs; the document explains them. */}
        <Route path="/auth/github" element={<LoginPage />} />
        <Route path="/auth/github/callback" element={<LoginPage />} />
        <Route path="/" element={<HomePage />} />
        <Route path="/docs" element={<DocsPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/links/:slug" element={<LinkDetailPage />} />
        <Route path="/account/sessions" element={<SessionsPage />} />
        <Route path="*" element={<PlaceholderPage title="No link here" />} />
      </Routes>
    </AppShell>
  );
}
