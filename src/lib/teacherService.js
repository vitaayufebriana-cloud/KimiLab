/**
 * teacherService.js — Pembacaan hasil kuis Firestore untuk Panel Guru.
 *
 * Sesuai AGENTS.md §1, Firestore hanya dipakai untuk sinkronisasi hasil
 * kuis. Modul ini TIDAK menulis data; pembacaan seluruh `attempts` hanya
 * diizinkan oleh firestore.rules untuk guru yang ditetapkan (custom claim
 * `teacher`/`admin` atau email pendidik terverifikasi).
 *
 * Firebase dimuat statis melalui firebaseService.js (sudah dipakai modul
 * cloud lain); fungsi ini aman dipanggil saat Firebase belum dikonfigurasi
 * — akan mengembalikan array kosong, bukan melempar error.
 */

import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import {
  db,
  isFirebaseConfigured,
  waitForAuthUser,
  FIREBASE_NOT_CONFIGURED_MESSAGE,
} from './firebaseService';

export class TeacherReadError extends Error {
  constructor(message, code = 'teacher-read-error') {
    super(message);
    this.name = 'TeacherReadError';
    this.code = code;
  }
}

/** Konversi Firestore Timestamp / nilai lainnya ke ISO string. */
const toIso = (value) => {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' ? value : null;
};

/**
 * Mengambil seluruh attempt yang tersimpan di Firestore.
 * @returns {Promise<Array<object>>} daftar attempt (terbaru lebih dulu)
 * @throws {TeacherReadError} bila belum login Google atau akses ditolak rules
 */
export async function fetchTeacherAttempts() {
  if (!isFirebaseConfigured || !db) {
    // Firebase opsional — panel tetap bisa menampilkan data lokal.
    console.warn('[teacherService]', FIREBASE_NOT_CONFIGURED_MESSAGE);
    return [];
  }

  const user = await waitForAuthUser();
  if (!user) {
    throw new TeacherReadError('not-signed-in', 'not-signed-in');
  }

  try {
    const snapshot = await getDocs(
      query(collection(db, 'attempts'), orderBy('createdAt', 'desc'))
    );

    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data() || {};
      return {
        ...data,
        id: docSnap.id,
        createdAt: toIso(data.createdAt),
        startedAt: toIso(data.startedAt),
        endedAt: toIso(data.endedAt),
      };
    });
  } catch (err) {
    const code = err?.code || 'permission-denied';
    const message =
      code === 'permission-denied'
        ? 'Akun Google ini belum diizinkan membaca data guru. Hubungi admin untuk menambahkan email/UID Anda ke aturan Firestore.'
        : `Gagal membaca data dari Firestore: ${err?.message || 'periksa koneksi Anda.'}`;
    console.warn('[teacherService] Gagal membaca attempts:', err);
    throw new TeacherReadError(message, code);
  }
}

export default { fetchTeacherAttempts, TeacherReadError };
