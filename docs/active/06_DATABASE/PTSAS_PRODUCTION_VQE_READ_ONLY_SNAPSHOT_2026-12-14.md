# Snapshot baca-saja PTSAS Production dan VQE — 14 Desember 2026

## Ringkasan

Snapshot ini membandingkan metadata ledger migration, katalog tabel/kolom, FORCE RLS, dan temuan Advisor untuk source PR #320 pada commit `c1124028fe9b1dade10cb3b61d472d7f5a6f4fde`. Tidak ada isi record aplikasi yang dibaca. Tidak ada migrasi, data, Auth, Storage, flag, atau konfigurasi hosting yang diubah.

| Pemeriksaan | PTSAS Production | VQE staging | Source PR #320 |
| --- | ---: | ---: | ---: |
| Ledger migration | 100 entri | 177 entri | 177 file |
| Tabel `public` | 162 | 191 | — |
| Tabel RLS aktif | 162/162 | 191/191 | — |
| Tabel FORCE RLS | 162/162 | 191/191 | — |

Source dan VQE cocok tepat pada 177/177 pasangan versi/nama. PTSAS mencatat 100 versi yang dikenal source; 77 versi belum ada, 49 berada sebelum atau sama dengan high-water PTSAS `20270316000000`, dan 28 berada setelahnya. Tidak ada versi Production di luar source. Tiga entri tidak mengembalikan nama, meski versi mengarah ke file source: `20261205000000`, `20261206000000`, dan `20270118000000`.

## Perbedaan tabel dan kolom yang terkonfirmasi

Terdapat 29 tabel yang ada di VQE tetapi tidak di PTSAS, dan tidak ditemukan tabel Production-only:

`library_book_import_batches`, `hris_employee_import_batches`, `library_circulation_import_batches`, `marketplace_mutation_requests`, `donation_mutation_requests`, `lms_submission_requests`, `lms_submission_grade_events`, `lms_learning_record_requests`, `cooperative_financial_import_batches`, `cooperative_financial_import_records`, `ppdb_document_access_events`, `ppdb_document_upload_requests`, `ppdb_document_upload_events`, `finance_legacy_unit_assignment_requests`, `guardian_candidate_accounts`, `quran_surahs`, `tahfidz_target_bulk_write_requests`, `tahfidz_student_ayah_progress`, `crm_broadcast_requests`, `crm_broadcast_recipients`, `alumni_community_events`, `hris_shift_templates`, `hris_shift_assignments`, `hris_shift_events`, `alumni_tracer_responses`, `alumni_tracer_mutation_requests`, `hris_employee_account_link_events`, `ppdb_interview_appointments`, dan `ppdb_interview_appointment_events`.

Sepuluh tabel dengan nama yang sama juga memiliki perbedaan kolom atau batas nilai:

| Tabel | Perbedaan yang terlihat di katalog |
| --- | --- |
| `candidates` | Kolom `public_submission_fingerprint` hanya ada di VQE. |
| `user_profiles` | Batas nilai `role` VQE menerima `Pegawai`; Production belum. |
| `profiles` | Batas nilai `role` VQE menerima `pegawai`; Production belum. |
| `tahfidz_records` | Kolom `surah_number` hanya ada di VQE. |
| `library_books` | Kolom `source_fingerprint` hanya ada di VQE. |
| `library_circulations` | Kolom `source_fingerprint` hanya ada di VQE. |
| `hris_employees` | `source_system`, `source_record_id`, `source_fingerprint`, dan `legacy_details` hanya ada di VQE. |
| `cooperative_sale_items` | `cost_snapshot_known` hanya ada di VQE; `cost_price` nullable di VQE tetapi `NOT NULL` di Production. |
| `cooperative_wallet_ledger` | `entry_sequence` hanya ada di VQE; batas `entry_type` VQE menerima `opening_balance`, Production belum. |
| `student_room_assignment_history` | Batas `event_type` VQE menerima `baseline_snapshot`, dan batas `change_source` menerima `migration_baseline`; Production belum. |

Perbandingan ini berasal dari hasil verbose `list_tables`; jenis kolom, opsi nullable, dan ekspresi check yang berbeda dicatat di atas. Pemeriksaan tersebut tidak mencakup keseluruhan definisi fungsi, trigger, policy, privilege, maupun kompatibilitas data terhadap constraint.

## Temuan Supabase Advisor terbaru

- **VQE:** leaked-password protection nonaktif; satu warning init-plan RLS pada `public.tahfidz_student_ayah_progress`.
- **PTSAS:** leaked-password protection nonaktif; dua warning init-plan pada `profiles` dan `user_profiles`; empat fungsi `SECURITY DEFINER` di schema `public` dapat dipanggil `authenticated`; satu duplicate index di `document_records`; satu trigger PPDB memakai fungsi dengan `search_path` yang dapat berubah.
- Security, performance, dan health checks Advisor semuanya melaporkan status pemeriksaan `complete`; ini tidak berarti semua warning selesai.

Jangan mencabut grant helper atau mengubah policy secara massal: fungsi-fungsi tersebut dapat menjadi bagian dari consumer/RLS lama. Pengaturan leaked-password protection adalah konfigurasi Auth proyek, bukan migration; perubahan harus ditinjau terpisah.

## Dampak terhadap promosi Production

Kecocokan ledger VQE/source menunjukkan staging menggunakan rangkaian migration source saat ini. Itu belum membuat PTSAS siap menerima 77 versi yang hilang. Sebanyak 49 versi yang hilang lebih tua atau sama dengan high-water Production; sebagian migration mengganti fungsi/trigger, mengubah constraint, atau mengisi proyeksi dari data lama. Apply linear atau `--include-all` dapat menghasilkan schema yang berbeda dari source, gagal karena data/consumer lama, atau meninggalkan konfigurasi fungsi yang tidak selaras.

Tahap aman berikutnya tetap rehearsal pada salinan PTSAS yang benar-benar dapat dipulihkan: jalankan rencana versi dan urutan migration secara terkendali, lalu bandingkan tabel/kolom, constraint, indeks, fungsi, trigger, policy, privilege, serta smoke test API tenant. File [triase migrasi statis 14 Desember](PTSAS_PRODUCTION_PENDING_MIGRATION_TRIAGE_2026-12-14.md) menguraikan 77 versi dan dampaknya. CI restore lokal sintetis bukan bukti bahwa backup PTSAS dapat dipulihkan.

**Keputusan saat snapshot:** jangan menerapkan migration ke PTSAS sampai rehearsal terhadap baseline Production dan pembandingan setelah restore berhasil. PTSAS tetap tanpa perubahan pada audit ini.


