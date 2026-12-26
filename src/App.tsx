import { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, useNavigate } from 'react-router-dom';
import AppToastContainer from './components/AppToastContainer.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import LoginModal from './components/LoginModal.tsx';
import Home from './routes/Home.tsx';
import useLoginModal from './store/loginModal.ts';
import useUsers from './store/users.ts';

const Manhwa = lazy(() => import('./routes/Manhwa.tsx'));
const Genres = lazy(() => import('./routes/Genres.tsx'));
const MangaDetail = lazy(() => import('./routes/MangaDetail.tsx'));
const MangaReader = lazy(() => import('./routes/MangaReader.tsx'));
const SearchPage = lazy(() => import('./routes/SearchPage.tsx'));
const AuthorPage = lazy(() => import('./routes/AuthorPage.tsx'));
const Library = lazy(() => import('./routes/Library.tsx'));
const NotFound = lazy(() => import('./routes/NotFound.tsx'));

function LoginRedirect() {
  const navigate = useNavigate();
  const openLoginModal = useLoginModal((state) => state.openLoginModal);

  useEffect(() => {
    openLoginModal();
    navigate('/', { replace: true });
  }, [navigate, openLoginModal]);

  return <Home />;
}

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf9f7] dark:bg-[#111114] amoled:bg-black transition-colors">
      <div className="w-7 h-7 rounded-full border-2 border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 border-t-rose-600 animate-spin" />
    </div>
  );
}

export default function App() {
  const initAuth = useUsers((state) => state.initAuth);
  const { isOpen: loginModalOpen, closeLoginModal } = useLoginModal();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  return (
    <ErrorBoundary>
      <AppToastContainer />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/manhwa" element={<Manhwa />} />
          <Route path="/genres" element={<Genres />} />
          <Route path="/genres/:category" element={<Genres />} />
          <Route path="/author" element={<AuthorPage />} />
          <Route path="/author/:name" element={<AuthorPage />} />
          <Route path="/manga/:id" element={<MangaDetail />} />
          <Route path="/read/:id/:ch" element={<MangaReader />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/search/:query" element={<SearchPage />} />
          <Route path="/library" element={<Library />} />
          <Route path="/login" element={<LoginRedirect />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <LoginModal open={loginModalOpen} onClose={closeLoginModal} />
    </ErrorBoundary>
  );
}
