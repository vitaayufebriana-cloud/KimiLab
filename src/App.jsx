import { useState, useEffect, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import PanelGuruModal from './components/PanelGuruModal';
import AuthPages from './components/auth/AuthPages';
import TeacherDashboard from './components/dashboard/TeacherDashboard';
import LearningCycle5E from './components/modules/LearningCycle5E';
import IntroductionPage from './components/intro/IntroductionPage';
import DeveloperFooter from './components/intro/DeveloperFooter';
import {
  getCurrentAuthUser,
  logoutUser,
  isCurrentUserTeacher,
} from './utils/authHelper';
import {
  getActiveOwnerId,
  hasGuestData,
  wasGuestLinkAsked,
  markGuestLinkAsked,
  claimGuestData,
} from './lib/ownerScope';
import GuestDataLinkModal from './components/common/GuestDataLinkModal';
import './App.css';

const DASHBOARD_HASHES = {
  siswa: '#/dashboard/siswa',
  guru: '#/dashboard/guru',
};

const getDashboardHash = (user) => (user?.role === 'guru' ? DASHBOARD_HASHES.guru : DASHBOARD_HASHES.siswa);

const isDashboardHash = (hash) => Object.values(DASHBOARD_HASHES).includes(hash);

const replaceHash = (hash) => {
  if (typeof window === 'undefined') return;
  const { pathname, search } = window.location;
  window.history.replaceState('', document.title, `${pathname}${search}${hash}`);
};

const GURU_UNLOCK_KEY = 'kimilab_guru_panel_unlocked';

/**
 * Status unlock Panel Guru hanya valid bila:
 * - flag sessionStorage cocok dengan owner (akun) yang sedang aktif, DAN
 * - peran guru masih terverifikasi dari identitas tepercaya.
 */
const readGuruAccess = () => {
  if (typeof window === 'undefined') return false;
  try {
    const unlockedFor = window.sessionStorage.getItem(GURU_UNLOCK_KEY);
    return Boolean(
      unlockedFor && unlockedFor === getActiveOwnerId() && isCurrentUserTeacher()
    );
  } catch {
    return false;
  }
};

const clearGuruUnlock = () => {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(GURU_UNLOCK_KEY);
  } catch {
    /* abaikan — storage bisa diblokir */
  }
};

export default function App() {
  const [toastMessage, setToastMessage] = useState('');
  const [authUser, setAuthUser] = useState(() => getCurrentAuthUser());

  // Halaman pertama: tanpa login tetap bisa buka beranda (mode tamu).
  // Data tamu disimpan di namespace 'guest' lewat lib/ownerScope.js.
  const [currentView, setCurrentView] = useState(() => {
    const active = getCurrentAuthUser();
    if (!active) {
      return 'home';
    }
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      if (['#login', '#register', '#registrasi', '#forgot', '#forgot-password', '#lupa-sandi'].includes(hash)) {
        return 'auth';
      }
      if (hash.startsWith('#modul-5e') || hash.startsWith('#5e')) {
        return 'module-5e';
      }
    }
    return 'home';
  });

  // Mode spesifik dalam halaman auth: 'login' | 'register' | 'forgot'
  const [authMode, setAuthMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#register' || hash === '#registrasi') return 'register';
      if (hash === '#forgot' || hash === '#forgot-password' || hash === '#lupa-sandi') return 'forgot';
    }
    return 'login';
  });

  // Tahap awal saat membuka Modul 5E ('engage' | 'explore' | 'explain' | 'elaborate' | 'evaluate')
  const [target5EStage, setTarget5EStage] = useState('engage');

  // Akses Panel Guru: diingat selama sesi tab browser (sessionStorage),
  // tetapi TIDAK pernah dipercaya tanpa memeriksa peran & owner aktif.
  const [guruAccess, setGuruAccess] = useState(readGuruAccess);
  const [panelGuruModalOpen, setPanelGuruModalOpen] = useState(false);

  // Modal penautan data tamu (sekali per akun; lihat lib/ownerScope.js).
  // Dihitung saat render & dari event auth — bukan dari dalam effect.
  const shouldAskGuestLink = (user) =>
    Boolean(user) && hasGuestData() && !wasGuestLinkAsked(getActiveOwnerId());
  const [guestLinkOpen, setGuestLinkOpen] = useState(() =>
    shouldAskGuestLink(getCurrentAuthUser())
  );

  // Tawarkan penautan data tamu (sekali per akun) — dipanggil dari handler
  // event auth saat login/logout, bukan dari dalam effect.
  const maybeAskGuestLink = (user) => setGuestLinkOpen(shouldAskGuestLink(user));

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage('');
    }, 3500);
  };

  useEffect(() => {
    const handleAuthEvent = (e) => {
      const user = e.detail !== undefined ? e.detail : getCurrentAuthUser();
      setAuthUser(user);
      maybeAskGuestLink(user);

      // Akun/peran berubah → unlock panel milik akun sebelumnya dicabut.
      if (!user || !isCurrentUserTeacher()) {
        clearGuruUnlock();
        setGuruAccess(false);
      }

      if (!user) {
        setCurrentView('auth');
        setAuthMode('login');
        replaceHash('#login');
      }
    };
    window.addEventListener('kimilab_auth_changed', handleAuthEvent);

    const handleHashChange = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#login') {
        setCurrentView('auth');
        setAuthMode('login');
      } else if (hash === '#register' || hash === '#registrasi') {
        setCurrentView('auth');
        setAuthMode('register');
      } else if (hash === '#forgot' || hash === '#forgot-password' || hash === '#lupa-sandi') {
        setCurrentView('auth');
        setAuthMode('forgot');
      } else if (isDashboardHash(hash)) {
        const active = getCurrentAuthUser();
        if (!active) {
          setCurrentView('auth');
          setAuthMode('login');
          replaceHash('#login');
          return;
        }
        const expectedHash = getDashboardHash(active);
        if (hash !== expectedHash) replaceHash(expectedHash);
        setAuthUser(active);
        setCurrentView('home');
      } else if (hash.startsWith('#modul-5e')) {
        setCurrentView('module-5e');
      } else if (!hash || hash === '#hero' || hash === '#beranda') {
        setCurrentView('home');
      }
    };
    window.addEventListener('hashchange', handleHashChange);

    return () => {
      window.removeEventListener('kimilab_auth_changed', handleAuthEvent);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  // Handler modal penautan data tamu
  const handleGuestLinkConfirm = () => {
    const linked = claimGuestData(getActiveOwnerId());
    setGuestLinkOpen(false);
    showToast(
      linked
        ? '🔗 Data belajar sebelumnya berhasil ditautkan ke akun Anda.'
        : 'Data sudah sesuai akun Anda.'
    );
  };

  const handleGuestLinkDismiss = () => {
    markGuestLinkAsked(getActiveOwnerId());
    setGuestLinkOpen(false);
  };

  // Membuka Panel Guru: peran dicek ulang SETIAP kali tombol ditekan,
  // sehingga status unlock yang tersimpan tidak bisa dipakai akun lain.
  const handleOpenPanelGuru = () => {
    if (!isCurrentUserTeacher()) {
      clearGuruUnlock();
      setGuruAccess(false);
      showToast('Akses Panel Guru hanya untuk akun guru yang terverifikasi.');
      return;
    }
    if (readGuruAccess()) {
      setGuruAccess(true);
      setCurrentView('panel-guru');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setPanelGuruModalOpen(true);
    }
  };

  // Sinkronkan hash dashboard (#/dashboard/siswa|guru) sesuai role aktif
  useEffect(() => {
    if (!authUser) return;
    const hash = window.location.hash.toLowerCase();
    if (isDashboardHash(hash) && hash !== getDashboardHash(authUser)) {
      replaceHash(getDashboardHash(authUser));
    }
  }, [authUser]);

  // Kode Panel Guru benar: unlock hanya untuk akun guru terverifikasi.
  const handlePanelGuruSuccess = useCallback(() => {
    if (!isCurrentUserTeacher()) {
      setPanelGuruModalOpen(false);
      showToast('Kode diterima, tetapi akun Anda tidak memiliki peran guru terverifikasi.');
      return;
    }
    try {
      window.sessionStorage.setItem(GURU_UNLOCK_KEY, getActiveOwnerId());
    } catch {
      /* abaikan — akses tetap terbuka untuk sesi state ini */
    }
    setGuruAccess(true);
    setPanelGuruModalOpen(false);
    setCurrentView('panel-guru');
    showToast('✅ Akses Panel Guru terbuka.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Navigasi ke Halaman Autentikasi
  const handleOpenAuth = (mode = 'login') => {
    const authHash = mode === 'register' ? '#register' : mode === 'forgot' ? '#forgot' : '#login';
    setAuthMode(mode);
    setCurrentView('auth');
    if (window.location.hash.toLowerCase() !== authHash) {
      window.location.hash = authHash;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Navigasi Kembali ke Dashboard Utama
  const handleBackToHome = () => {
    setCurrentView('home');
    replaceHash(authUser ? getDashboardHash(authUser) : '#beranda');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Masuk sebagai Tamu: tidak menyimpan akun, data dipisahkan ke namespace 'guest'
  // di lib/ownerScope.js (getActiveOwnerId mengembalikan 'guest' saat authUser null).
  const handleGuestEnter = () => {
    setCurrentView('home');
    replaceHash('#beranda');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast('👤 Beranda dalam mode tamu — progres belajar disimpan di perangkat Anda.');
  };

  // Callback saat Login / Registrasi Berhasil
  const handleAuthSuccess = (user, msg) => {
    setAuthUser(user);
    showToast(msg || `Selamat datang di KimiLab, ${user.name}!`);
    setTimeout(() => {
      setCurrentView('home');
      replaceHash(getDashboardHash(user));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 800);
  };

  // Logout Akun -> Kembali ke Halaman Login Utama
  const handleLogout = () => {
    // Cabut status unlock Panel Guru agar tidak terbawa ke akun berikutnya.
    clearGuruUnlock();
    setGuruAccess(false);
    setPanelGuruModalOpen(false);
    // Keluarkan sesi Firebase juga (jika ada) tanpa menahan logout lokal
    import('./lib/firebaseService')
      .then(({ firebaseSignOut }) => firebaseSignOut())
      .catch(() => {});
    logoutUser();
    setAuthUser(null);
    setCurrentView('auth');
    setAuthMode('login');
    replaceHash('#login');
    showToast('👋 Anda telah keluar. Silakan masuk kembali untuk melanjutkan.');
  };

  // Membuka Modul Pembelajaran 5E pada Tahap Tertentu
  const handleOpen5EStage = (stageId = 'engage') => {
    setTarget5EStage(stageId);
    setCurrentView('module-5e');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ===========================================================================
  // 1. JIKA MEMBUKA HALAMAN AUTH: TAMPILKAN HALAMAN AUTENTIKASI
  // (Tanpa login tetap bisa buka beranda — lihat cabang return bawah ini.)
  // ===========================================================================
  if (currentView === 'auth') {
    return (
      <div className="app-layout">
        <AuthPages
          key={authMode}
          initialMode={authMode}
          onBackToHome={authUser ? handleBackToHome : handleGuestEnter}
          onAuthSuccess={handleAuthSuccess}
          onGuestEnter={handleGuestEnter}
        />

        {/* Toast Notification */}
        {toastMessage && (
          <div className="toast-notification" role="status" aria-live="polite">
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    );
  }

  // ===========================================================================
  // 2. JIKA MEMBUKA MODUL PEMBELAJARAN LEARNING CYCLE 5E
  // ===========================================================================
  if (currentView === 'module-5e') {
    return (
      <div className="app-layout app-layout-with-sidebar">
        <Sidebar
          authUser={authUser}
          onOpenAuth={handleOpenAuth}
          onLogout={handleLogout}
          currentView="module-5e"
          onNavigateHome={handleBackToHome}
          onOpen5EStage={handleOpen5EStage}
          onOpenPanelGuru={handleOpenPanelGuru}
          onNotify={showToast}
        />

        <div className="app-content">
          <LearningCycle5E
            key={target5EStage}
            initialStage={target5EStage}
            onBackToDashboard={handleBackToHome}
            onNotify={showToast}
          />
        </div>

        <PanelGuruModal
          isOpen={panelGuruModalOpen}
          onClose={() => setPanelGuruModalOpen(false)}
          onSuccess={handlePanelGuruSuccess}
        />

        <GuestDataLinkModal
          isOpen={guestLinkOpen}
          onConfirm={handleGuestLinkConfirm}
          onDismiss={handleGuestLinkDismiss}
        />

        {toastMessage && (
          <div className="toast-notification" role="status" aria-live="polite">
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    );
  }

  // ===========================================================================
  // 3. PANEL GURU (dilindungi kode akses, dibuka lewat sidebar)
  // ===========================================================================
  if (currentView === 'panel-guru' && guruAccess && isCurrentUserTeacher()) {
    return (
      <div className="app-layout app-layout-with-sidebar">
        <Sidebar
          authUser={authUser}
          onOpenAuth={handleOpenAuth}
          onLogout={handleLogout}
          currentView="panel-guru"
          onNavigateHome={handleBackToHome}
          onOpen5EStage={handleOpen5EStage}
          onOpenPanelGuru={handleOpenPanelGuru}
          onNotify={showToast}
        />

        <div className="app-content">
          <div className="panel-guru-topbar">
            <button
              type="button"
              className="btn-back-dashboard"
              onClick={handleBackToHome}
              title="Kembali ke Beranda"
            >
              <span aria-hidden="true">&larr;</span>
              <span>Beranda</span>
            </button>
            <h1 className="panel-guru-topbar-title">Panel Guru</h1>
          </div>

          <TeacherDashboard
            authUser={authUser}
            onPreview5EModule={handleOpen5EStage}
          />
        </div>

        <PanelGuruModal
          isOpen={panelGuruModalOpen}
          onClose={() => setPanelGuruModalOpen(false)}
          onSuccess={handlePanelGuruSuccess}
        />

        <GuestDataLinkModal
          isOpen={guestLinkOpen}
          onConfirm={handleGuestLinkConfirm}
          onDismiss={handleGuestLinkDismiss}
        />

        {toastMessage && (
          <div className="toast-notification" role="status" aria-live="polite">
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    );
  }

  // ===========================================================================
  // 4. TAMPILAN BERANDA (INTRODUCTION PAGE — tanpa materi & kuis)
  // ===========================================================================
  return (
    <div className="app-layout app-layout-with-sidebar">
      {/* 1. Sidebar: Navigasi Utama + Status Akun Role KimiLab */}
      <Sidebar
        authUser={authUser}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
        currentView="home"
        onNavigateHome={handleBackToHome}
        onOpen5EStage={handleOpen5EStage}
        onOpenPanelGuru={handleOpenPanelGuru}
        onNotify={showToast}
      />

      <div className="app-content">
      {/* Main Content Area — Introduction Page (tanpa materi & kuis) */}
      <main id="main-content">
        <IntroductionPage
          authUser={authUser}
          onStartLearning={() => handleOpen5EStage('engage')}
          onOpenPanelGuru={handleOpenPanelGuru}
        />
      </main>

      {/* Footer Identitas Pengembang */}
      <DeveloperFooter />
      </div>
      {/* /.app-content */}

      <PanelGuruModal
        isOpen={panelGuruModalOpen}
        onClose={() => setPanelGuruModalOpen(false)}
        onSuccess={handlePanelGuruSuccess}
      />

      <GuestDataLinkModal
        isOpen={guestLinkOpen}
        onConfirm={handleGuestLinkConfirm}
        onDismiss={handleGuestLinkDismiss}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="toast-notification" role="status" aria-live="polite">
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
