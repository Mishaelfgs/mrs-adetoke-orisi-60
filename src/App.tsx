import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { PageTitle } from './components/ui'
import GalleryPage from './pages/GalleryPage'
import HomePage from './pages/HomePage'
import MessagePage from './pages/MessagePage'
import RecordPage from './pages/RecordPage'
import TributesPage from './pages/TributesPage'

const AdminPage = lazy(() => import('./features/admin/AdminPage'))

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="message" element={<MessagePage />} />
          <Route path="gallery" element={<GalleryPage />} />
          <Route path="voice" element={<RecordPage key="voice" kind="voice" />} />
          <Route path="video" element={<RecordPage key="video" kind="video" />} />
          <Route path="tributes" element={<TributesPage />} />
          <Route path="admin" element={<Suspense><AdminPage /></Suspense>} />
          <Route path="*" element={<><PageTitle title="We couldn’t find that page" /><p className="text-center"><Link className="btn-primary" to="/">Go home</Link></p></>} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
