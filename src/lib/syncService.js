/**
 * syncService.js — Antrean sinkronisasi hasil kuis (local-first → cloud).
 *
 * Setiap submit kuis memasukkan satu "attempt" ke antrean lokal
 * (localStorage key `kimilab_pending_attempts`). Antrean dikirim ke
 * Firestore oleh `syncPending()` — bisa dipicu manual lewat tombol
 * "Coba Kirim Lagi" di Sidebar, atau otomatis setelah login Google.
 *
 * Modul ini sengaja TIDAK mengimpor Firebase secara statis agar bundle
 * awal tetap ringan; Firebase dimuat dinamis hanya saat sync berjalan.
 */

import { sameAttempt } from './attemptContract';
import { getActiveOwnerId, PENDING_KEY, GUEST_OWNER } from './ownerScope';

export { PENDING_KEY };

const MAX_PENDING = 50;

/**
 * Membaca SELURUH antrean attempt (semua owner) dari localStorage.
 * @returns {Array<object>}
 */
const readAllPending = () => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[syncService] Gagal membaca antrean pending:', err);
    return [];
  }
};

/**
 * Membaca antrean attempt yang belum tersinkron DAN milik owner aktif.
 * Item milik akun lain tidak pernah ditampilkan/dikirim agar hasil kuis
 * tidak terbawa ke akun lain (revisi #1).
 * @returns {Array<object>}
 */
export const getPendingAttempts = () => {
  const ownerId = getActiveOwnerId();
  return readAllPending().filter(
    (item) => (item?.ownerId || GUEST_OWNER) === ownerId
  );
};

export const getPendingCount = () => getPendingAttempts().length;

const persistQueue = (list) => {
  try {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify(list));
  } catch (err) {
    console.warn('[syncService] Gagal menyimpan antrean pending:', err);
  }
  window.dispatchEvent(new CustomEvent('kimilab_pending_changed', { detail: list.length }));
  return list;
};

/**
 * Memasukkan attempt ke antrean pending (idempotent — tidak duplikat
 * berdasarkan attemptId atau kontrak sameAttempt).
 * @param {object} attempt
 * @returns {Array<object>} antrean terbaru
 */
export const enqueuePendingAttempt = (attempt) => {
  if (typeof window === 'undefined' || !attempt) return [];
  const list = readAllPending();
  const ownerId = getActiveOwnerId();

  const isDuplicate = list.some(
    (item) =>
      (item.attemptId && attempt.attemptId && item.attemptId === attempt.attemptId) ||
      (sameAttempt(item, attempt) && (item.ownerId || GUEST_OWNER) === ownerId)
  );
  if (isDuplicate) return list;

  const next = [
    ...list,
    { ...attempt, ownerId, queuedAt: new Date().toISOString() },
  ].slice(-MAX_PENDING);
  return persistQueue(next);
};

/**
 * Mengirim attempt pending ke Firestore — HANYA milik akun yang sedang
 * aktif & cocok dengan sesi Firebase (uid).
 * - Berhasil → attempt dihapus dari antrean.
 * - Gagal jaringan/lainnya → attempt tetap di antrean untuk percobaan berikutnya.
 * - Belum login Google → berhenti, antrean tidak diubah.
 * - Ada item milik akun lain / belum ditautkan → tidak pernah dikirim
 *   (reason 'not-linked'), agar hasil kuis tidak terbawa ke akun lain.
 *
 * @returns {Promise<{ synced: number, failed: number, pending: number, skipped?: number, reason?: string, message?: string }>}
 */
export async function syncPending() {
  const queue = getPendingAttempts();

  if (queue.length === 0) {
    window.dispatchEvent(
      new CustomEvent('kimilab_sync_completed', { detail: { synced: 0, failed: 0, pending: 0, reason: 'empty' } })
    );
    return { synced: 0, failed: 0, pending: 0, reason: 'empty' };
  }

  // Muat Firebase hanya saat dibutuhkan
  let saveAttempt, NotSignedInError, waitForAuthUser;
  try {
    ({ saveAttempt, NotSignedInError } = await import('./cloudService'));
    ({ waitForAuthUser } = await import('./firebaseService'));
  } catch (err) {
    console.warn('[syncService] Gagal memuat modul cloud:', err);
    return { synced: 0, failed: 0, pending: queue.length, reason: 'module-error', message: err?.message };
  }

  // Kunci keamanan: hanya item yang ownerId-nya cocok dengan sesi Firebase
  // yang boleh dikirim. Sisanya (local:/guest/uid lain) tetap menunggu.
  const sessionUser = await waitForAuthUser();
  const sessionUid = sessionUser?.uid || null;
  const activeOwner = getActiveOwnerId();

  if (!sessionUid || activeOwner !== sessionUid) {
    const reason = sessionUid ? 'not-linked' : 'not-signed-in';
    window.dispatchEvent(
      new CustomEvent('kimilab_sync_completed', {
        detail: { synced: 0, failed: 0, pending: queue.length, reason },
      })
    );
    return { synced: 0, failed: 0, pending: queue.length, reason };
  }

  const sendable = queue.filter((item) => item?.ownerId === sessionUid);
  const deferred = queue.filter((item) => item?.ownerId !== sessionUid);

  const remaining = [...deferred];
  let synced = 0;
  let failed = 0;
  let stoppedEarly = false;

  for (let i = 0; i < sendable.length; i += 1) {
    const attempt = sendable[i];
    try {
      await saveAttempt(attempt);
      synced += 1;
    } catch (err) {
      failed += 1;
      remaining.push(attempt);

      if (NotSignedInError && err instanceof NotSignedInError) {
        // Belum ada sesi Firebase — sisanya jangan dicoba, tetap antre
        remaining.push(...sendable.slice(i + 1));
        stoppedEarly = true;
        console.warn('[syncService] Sync dihentikan: belum login Google.');
        break;
      }
      console.warn('[syncService] Gagal mengirim attempt:', err);
    }
  }

  persistQueue(remaining);
  const reason = stoppedEarly
    ? 'not-signed-in'
    : deferred.length > 0
      ? 'not-linked'
      : 'done';
  window.dispatchEvent(
    new CustomEvent('kimilab_sync_completed', {
      detail: { synced, failed, pending: remaining.length, reason },
    })
  );

  return {
    synced,
    failed,
    pending: remaining.length,
    skipped: deferred.length,
    reason,
  };
}
