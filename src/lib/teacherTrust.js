/**
 * teacherTrust.js — Sumber kebenaran peran guru yang TEpercaya.
 *
 * Masalah yang diatasi (revisi #3: "Peran guru mudah dipalsukan" / 02-03):
 * Sebelumnya peran 'guru' diberikan hanya karena pengguna mengetik kode
 * ber-8-karakter atau lebih di formulir. Kode tersebut sepenuhnya berada di
 * klien, sehingga siapa pun bisa menjadi guru.
 *
 * Prinsip baru: peran guru TIDAK pernah ditentukan oleh input teks pengguna.
 * Peran hanya diberikan bila identitasnya tepercaya, melalui salah satu:
 *   1. Custom claim Firebase (`teacher: true` / `admin: true`) — dibaca dari
 *      ID token yang ditandatangani Firebase, bukan dari localStorage.
 *   2. Daftar UID Firebase yang disetujui admin.
 *   3. Daftar email pendidik yang disetujui admin (untuk akun lokal).
 *
 * Catatan arsitektur (AGENTS.md §1): aplikasi tetap 100% client-side. Dalam
 * konfigurasi tanpa backend, daftar ini tertanam saat build (bukan hasil
 * input pengguna). Untuk produksi, pindahkan daftar ini ke Firestore yang
 * dilindungi aturan admin dan/atau custom claim Firebase Admin SDK.
 */

/**
 * Email pendidik yang disetujui. Hanya email inilah yang boleh mendaftar
 * sebagai guru melalui formulir lokal. Tambahkan email sekolah resmi di sini.
 */
export const TRUSTED_TEACHER_EMAILS = [
  'guru@kimilab.id', // akun guru demo bawaan
  'pendidik@kimilab.id', // contoh email pendidik resmi — ganti dengan email sekolah asli
];

/**
 * UID Firebase Auth pendidik yang disetujui (dari Firebase Console).
 * Bisa juga dipakai bersama custom claim.
 */
export const TRUSTED_TEACHER_UIDS = [
  // contoh: '7xQm...uidDariFirebaseConsole',
];

const normalize = (value) => (value || '').trim().toLowerCase();

/** Cek apakah email termasuk daftar pendidik tepercaya. */
export const isTrustedTeacherEmail = (email) => {
  const cleanEmail = normalize(email);
  return Boolean(cleanEmail && TRUSTED_TEACHER_EMAILS.includes(cleanEmail));
};

/**
 * Cek apakah sebuah identitas berhak memegang peran guru.
 *
 * @param {{ email?: string, uid?: string, isTeacherClaim?: boolean }} identity
 * @returns {boolean}
 */
export const isTrustedTeacherIdentity = ({ email, uid, isTeacherClaim } = {}) => {
  // Custom claim berasal dari ID token Firebase yang ditandatangani server → paling tepercaya.
  if (isTeacherClaim === true) return true;

  const cleanUid = (uid || '').trim();
  if (cleanUid && TRUSTED_TEACHER_UIDS.includes(cleanUid)) return true;

  return isTrustedTeacherEmail(email);
};

export default {
  TRUSTED_TEACHER_EMAILS,
  TRUSTED_TEACHER_UIDS,
  isTrustedTeacherEmail,
  isTrustedTeacherIdentity,
};
