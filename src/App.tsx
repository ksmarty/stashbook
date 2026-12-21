import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { CatalogPage } from './pages/CatalogPage';
import { EntryDetailPage } from './pages/EntryDetailPage';
import { JournalPage } from './pages/JournalPage';
import { LogEntryPage } from './pages/LogEntryPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { SavedPage } from './pages/SavedPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<CatalogPage />} />
        <Route path="catalog" element={<Navigate to="/" replace />} />
        <Route path="journal" element={<JournalPage />} />
        <Route path="catalog/:productId" element={<ProductDetailPage />} />
        <Route path="log/:productId" element={<LogEntryPage mode="new" />} />
        <Route path="entries/:entryId" element={<EntryDetailPage />} />
        <Route path="entries/:entryId/edit" element={<LogEntryPage mode="edit" />} />
        <Route path="saved" element={<SavedPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
