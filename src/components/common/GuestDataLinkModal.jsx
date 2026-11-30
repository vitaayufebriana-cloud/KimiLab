import { useEffect, useRef } from 'react';

/**
 * Modal penautan data tamu (warisan legacy tanpa pemilik).
 *
 * Muncul sekali per akun ketika masih ada data belajar/hasil kuis di
 * perangkat yang tidak memiliki owner (dibuat sebelum revisi per-owner
 * storage). Pengguna memilih:
 *  - "Tautkan" → data dipindahkan ke namespace akun aktif (ownerScope.claimGuestData)
 *  - "Biarkan" → data tetap sebagai tamu, tidak pernah dibawa ke akun lain
 *
 * @param {{
 *   isOpen: boolean,
 *   onConfirm: () => void,
 *   onDismiss: () => void,
 * }} props
 */
export default function GuestDataLinkModal({ isOpen, onConfirm, onDismiss }) {
  const confirmRef = useRef(null);
  const prevOpen = useRef(isOpen);

  // Reset & fokus ke tombol utama saat modal dibuka
  useEffect(() => {
    if (!isOpen || prevOpen.current) {
      prevOpen.current = isOpen;
      return undefined;
    }
    prevOpen.current = isOpen;
    const timer = setTimeout(() => confirmRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // Tutup dengan Escape (Escape = pilih "Biarkan", tidak memaksa)
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onDismiss();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onDismiss]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-link-modal-title"
      aria-describedby="guest-link-modal-desc"
      onClick={onDismiss}
    >
      <div className="modal-content-box guest-link-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="modal-subtitle" style={{ color: 'var(--um-blue)' }}>
              Data di Perangkat Ini
            </span>
            <h3 id="guest-link-modal-title" className="modal-title" style={{ fontSize: '1.25rem' }}>
              Tautkan Hasil Belajar Sebelumnya?
            </h3>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onDismiss}
            aria-label="Tutup modal"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="modal-body guest-link-body">
          <p id="guest-link-modal-desc" className="guest-link-desc">
            Kami menemukan hasil kuis, draf jawaban, dan progres belajar lama
            yang tersimpan di perangkat ini <strong>tanpa terikat akun</strong>.
            Tautkan ke akun Anda agar tidak hilang — atau biarkan sebagai data
            tamu yang tidak akan dibawa ke akun mana pun.
          </p>
          <ul className="modal-checklist guest-link-checklist">
            <li>📝 Riwayat &amp; skor kuis evaluasi</li>
            <li>✍️ Draf jawaban yang sedang berjalan</li>
            <li>📈 Progres Learning Cycle 5E</li>
          </ul>
        </div>

        <div className="guest-link-actions">
          <button type="button" id="btn-guest-link-dismiss" className="btn-ghost-plain" onClick={onDismiss}>
            Biarkan
          </button>
          <button
            type="button"
            id="btn-guest-link-confirm"
            ref={confirmRef}
            className="btn-nav-save"
            style={{ padding: '0.55rem 1.1rem' }}
            onClick={onConfirm}
          >
            🔗 Tautkan ke Akun Saya
          </button>
        </div>
      </div>
    </div>
  );
}
