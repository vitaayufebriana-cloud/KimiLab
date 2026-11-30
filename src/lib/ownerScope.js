/**
 * ownerScope.js — Identitas pemilik data & namespace kunci localStorage.
 *
 * Masalah yang diatasi (revisi #1: "Hasil kuis terbawa ke akun lain"):
 * Sebelumnya seluruh data belajar memakai kunci global tanpa pemilik
 * (`kimilab_quiz_*`, `kimilab_user_progress`, `kimilab_5e_progress`,
 * `kimilab_explore_observations`, `kimilab_pending_attempts`), sehingga
 * pergantian akun di browser yang sama ikut membawa progres & antrean
 * hasil kuis akun sebelumnya.
 *
 * Solusi:
 * - Setiap data lokal dinamespakan per owner: `<kunci>::<ownerId>`.
 * - ownerId:
 *     - UID Firebase    → akun Masuk dengan Google (untuk sinkronisasi cloud).
 *     - `local:<email>` → akun login username/password lokal.
 *     - `guest`         → tidak ada akun aktif / data warisan (legacy).
 * - Data legacy tanpa pemilik dimigrasikan ke namespace `guest` satu kali,
 *   lalu pengguna ditawarkan penautan lewat modal (sekali per akun).
 * - Akun Google dengan email sama dengan akun lokal → penautan otomatis.
 *
 * Modul ini TIDAK mengimpor Firebase agar aman dimuat di awal bundle.
 */

import { getCurrentAuthUser } from '../utils/authHelper.js';

export const GUEST_OWNER = 'guest';

/** Kunci localStorage antrean hasil kuis (satu antrean untuk semua owner). */
export const PENDING_KEY = 'kimilab_pending_attempts';

const MIGRATED_FLAG = 'kimilab_owner_scope_migrated';
const ASKED_PREFIX = 'kimilab_guest_link_asked';

/** Kunci legacy yang dipindahkan ke namespace guest saat migrasi. */
const LEGACY_OWNED_BASES = [
  'kimilab_user_progress',
  'kimilab_5e_progress',
  'kimilab_explore_observations',
];

const isKnownOwnedBase = (base) =>
  base.startsWith('kimilab_quiz_') || LEGACY_OWNED_BASES.includes(base);

/**
 * Owner aktif saat ini.
 * @returns {string} UID Firebase | `local:<email>` | `guest`
 */
export const getActiveOwnerId = () => {
  if (typeof window === 'undefined') return GUEST_OWNER;
  try {
    const user = getCurrentAuthUser();
    if (!user) return GUEST_OWNER;
    if (user.uid) return user.uid;
    const identity = (user.email || user.username || '').trim().toLowerCase();
    return identity ? `local:${identity}` : GUEST_OWNER;
  } catch (err) {
    console.warn('[ownerScope] Gagal menentukan owner aktif:', err);
    return GUEST_OWNER;
  }
};

/**
 * Menambahkan suffix owner pada sebuah kunci dasar.
 * @param {string} base
 * @returns {string}
 */
export const scopedKey = (base) => `${base}::${getActiveOwnerId()}`;

/**
 * Menambahkan suffix owner tertentu pada kunci dasar.
 * @param {string} base
 * @param {string} ownerId
 * @returns {string}
 */
export const scopedKeyFor = (base, ownerId) => `${base}::${ownerId}`;

/**
 * Memigrasikan kunci legacy (tanpa suffix owner) ke namespace `guest`
 * dan menstempel item antrean tanpa `ownerId` menjadi `guest`.
 * Berjalan satu kali (dijaga flag `kimilab_owner_scope_migrated`).
 */
export const ensureOwnerScopedStorage = () => {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(MIGRATED_FLAG) === '1') return;

    const keys = Object.keys(window.localStorage);
    keys.forEach((key) => {
      const isLegacyQuiz = key.startsWith('kimilab_quiz_') && !key.includes('::');
      const isLegacyBase = LEGACY_OWNED_BASES.includes(key);
      if (!isLegacyQuiz && !isLegacyBase) return;

      const target = scopedKeyFor(key, GUEST_OWNER);
      const value = window.localStorage.getItem(key);
      if (value !== null && window.localStorage.getItem(target) === null) {
        window.localStorage.setItem(target, value);
      }
      window.localStorage.removeItem(key);
    });

    const raw = window.localStorage.getItem(PENDING_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const stamped = list.map((item) =>
          item && item.ownerId ? item : { ...(item || {}), ownerId: GUEST_OWNER }
        );
        window.localStorage.setItem(PENDING_KEY, JSON.stringify(stamped));
      }
    }

    window.localStorage.setItem(MIGRATED_FLAG, '1');
  } catch (err) {
    console.warn('[ownerScope] Gagal memigrasikan kunci legacy:', err);
  }
};

// Jalankan migrasi sedini mungkin saat modul dimuat (idempotent).
ensureOwnerScopedStorage();

/**
 * Memindahkan seluruh data milik `fromOwner` ke `toOwner`
 * (kunci scoped + item antrean). Kunci tujuan yang sudah terisi
 * tidak ditimpa agar data tujuan tidak hilang.
 * @param {string} fromOwner
 * @param {string} toOwner
 * @returns {boolean} true bila ada data yang dipindahkan
 */
const moveDataBetweenOwners = (fromOwner, toOwner) => {
  if (!fromOwner || !toOwner || fromOwner === toOwner) return false;
  if (typeof window === 'undefined') return false;

  let moved = false;
  try {
    const suffix = `::${fromOwner}`;
    Object.keys(window.localStorage).forEach((key) => {
      if (!key.endsWith(suffix)) return;
      const base = key.slice(0, -suffix.length);
      if (!isKnownOwnedBase(base)) return;
      const target = scopedKeyFor(base, toOwner);
      if (window.localStorage.getItem(target) === null) {
        window.localStorage.setItem(target, window.localStorage.getItem(key));
        window.localStorage.removeItem(key);
        moved = true;
      }
    });

    const raw = window.localStorage.getItem(PENDING_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        let touched = false;
        const next = list.map((item) => {
          const owner = item?.ownerId || GUEST_OWNER;
          if (owner === fromOwner) {
            touched = true;
            return { ...item, ownerId: toOwner };
          }
          return item;
        });
        if (touched) {
          window.localStorage.setItem(PENDING_KEY, JSON.stringify(next));
          moved = true;
        }
      }
    }
  } catch (err) {
    console.warn('[ownerScope] Gagal memindahkan data antar owner:', err);
  }
  return moved;
};

/** Memberi tahu komponen yang bereaktif bahwa data lokal berpindah owner. */
const notifyDataChanged = () => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('kimilab_quiz_updated'));
  window.dispatchEvent(new Event('kimilab_progress_updated'));
  window.dispatchEvent(new Event('kimilab_5e_updated'));
  window.dispatchEvent(new Event('kimilab_observations_updated'));
  window.dispatchEvent(new CustomEvent('kimilab_pending_changed', { detail: undefined }));
};

/**
 * Mengecek apakah masih ada data `guest` (warisan legacy / belum ditautkan).
 * @returns {boolean}
 */
export const hasGuestData = () => {
  if (typeof window === 'undefined') return false;
  ensureOwnerScopedStorage();
  try {
    const suffix = `::${GUEST_OWNER}`;
    const hasScoped = Object.keys(window.localStorage).some((key) => {
      if (!key.endsWith(suffix)) return false;
      return isKnownOwnedBase(key.slice(0, -suffix.length));
    });
    if (hasScoped) return true;

    const raw = window.localStorage.getItem(PENDING_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return (
      Array.isArray(list) &&
      list.some((item) => (item?.ownerId || GUEST_OWNER) === GUEST_OWNER)
    );
  } catch (err) {
    console.warn('[ownerScope] Gagal mengecek data guest:', err);
    return false;
  }
};

/**
 * Menandai bahwa pengguna sudah pernah ditanya penautan data guest.
 * @param {string} ownerId
 */
export const markGuestLinkAsked = (ownerId) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${ASKED_PREFIX}::${ownerId}`, '1');
  } catch (err) {
    console.warn('[ownerScope] Gagal menyimpan status tanya penautan:', err);
  }
};

/**
 * @param {string} ownerId
 * @returns {boolean} true bila pengguna ini sudah pernah ditanya
 */
export const wasGuestLinkAsked = (ownerId) => {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${ASKED_PREFIX}::${ownerId}`) === '1';
  } catch {
    return false;
  }
};

/**
 * Menautkan seluruh data `guest` ke owner aktif (dipanggil dari modal
 * saat pengguna memilih "Tautkan").
 * @param {string} ownerId
 * @returns {boolean} true bila ada data yang ditautkan
 */
export const claimGuestData = (ownerId) => {
  const target = ownerId || getActiveOwnerId();
  const moved = moveDataBetweenOwners(GUEST_OWNER, target);
  markGuestLinkAsked(target);
  if (moved) notifyDataChanged();
  return moved;
};

/**
 * Menautkan otomatis data akun lokal `local:<email>` ke UID Google
 * saat email yang login Google sama dengan akun lokal sebelumnya.
 * @param {string} email
 * @param {string} uid
 * @returns {boolean} true bila ada data yang dipindahkan
 */
export const claimLocalDataForGoogle = (email, uid) => {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !uid) return false;
  const moved = moveDataBetweenOwners(`local:${cleanEmail}`, uid);
  if (moved) notifyDataChanged();
  return moved;
};

export default {
  GUEST_OWNER,
  PENDING_KEY,
  getActiveOwnerId,
  scopedKey,
  scopedKeyFor,
  ensureOwnerScopedStorage,
  hasGuestData,
  markGuestLinkAsked,
  wasGuestLinkAsked,
  claimGuestData,
  claimLocalDataForGoogle,
};
