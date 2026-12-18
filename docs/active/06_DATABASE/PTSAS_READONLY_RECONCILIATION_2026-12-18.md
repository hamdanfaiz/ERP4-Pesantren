# Rekonsiliasi PTSAS Production 18 Desember 2026

## Ruang lingkup

Pemeriksaan baca-saja terhadap proyek PTSAS `ptsasgdvgrbdtgyqieie` dan source `main` pada commit `cc2f1bbff349813f0a55f11e9360106ad59420bf`. Kueri hanya membaca ledger migrasi dan nama tabel katalog PostgreSQL. Tidak ada baris transaksi aplikasi yang dibaca dan tidak ada perubahan pada Production.

## Hasil ledger

- Source memuat 214 file migrasi. Ledger memuat 178 versi sampai `20270416000000`.
- Semua versi ledger ditemukan di source. Nama yang tersedia cocok dengan nama file. Tiga entri tidak memiliki nama, yaitu `20261205000000`, `20261206000000`, `20270118000000`.
- 36 versi source belum tercatat di ledger. Seluruh versi tersebut berada setelah versi ledger tertinggi. Kesamaan versi dan nama belum membuktikan kesamaan SQL atau efek migrasi.

### Versi yang belum tercatat

- `supabase/migrations/20270417000000_accounting_foundation.sql`
- `supabase/migrations/20270418000000_accounting_spp_posting_rules.sql`
- `supabase/migrations/20270419000000_accounting_financial_reports.sql`
- `supabase/migrations/20270420000000_accounting_reconciliation_guards.sql`
- `supabase/migrations/20270421000000_accounting_bank_reconciliation.sql`
- `supabase/migrations/20270422000000_accounting_donation_posting.sql`
- `supabase/migrations/20270423000000_accounting_source_post_guards.sql`
- `supabase/migrations/20270424000000_accounting_payables.sql`
- `supabase/migrations/20270425000000_accounting_fixed_assets.sql`
- `supabase/migrations/20270426000000_accounting_budget_comparison.sql`
- `supabase/migrations/20270427000000_accounting_fund_controls.sql`
- `supabase/migrations/20270428000000_accounting_expense_posting.sql`
- `supabase/migrations/20270429000000_accounting_cooperative_posting.sql`
- `supabase/migrations/20270430000000_accounting_spp_advance_application.sql`
- `supabase/migrations/20270501000000_accounting_spp_reconciliation_advances.sql`
- `supabase/migrations/20270502000000_accounting_inventory_valuation.sql`
- `supabase/migrations/20270503000000_accounting_inventory_journal_reference.sql`
- `supabase/migrations/20270504000000_accounting_catalog_indexes.sql`
- `supabase/migrations/20270505000000_accounting_source_tenant_keys.sql`
- `supabase/migrations/20270506000000_accounting_receivables_aging.sql`
- `supabase/migrations/20270507000000_accounting_bank_group_matching.sql`
- `supabase/migrations/20270508000000_accounting_period_serialization.sql`
- `supabase/migrations/20270509000000_finance_bill_due_dates.sql`
- `supabase/migrations/20270510000000_accounting_dimensions.sql`
- `supabase/migrations/20270511000000_accounting_cashbook_report.sql`
- `supabase/migrations/20270512000000_accounting_psak118_presentation.sql`
- `supabase/migrations/20270513000000_accounting_tax_register.sql`
- `supabase/migrations/20270514000000_accounting_tax_corrections.sql`
- `supabase/migrations/20270515000000_accounting_ledger_export.sql`
- `supabase/migrations/20270516000000_accounting_management_measures.sql`
- `supabase/migrations/20270517000000_communication_class_audiences.sql`
- `supabase/migrations/20270518000000_diniyah_assessment_rules.sql`
- `supabase/migrations/20270519000000_communication_scheduled_publication.sql`
- `supabase/migrations/20270520000000_tahfidz_exam_rubrics.sql`
- `supabase/migrations/20270521000000_student_savings.sql`
- `supabase/migrations/20270522000000_finance_installment_bills.sql`

## Pemeriksaan keberadaan tabel

Pencarian teks `CREATE TABLE` dalam migrasi 202704–202705 menghasilkan 59 deklarasi yang dapat dikenali. Nama 12 tabel ditemukan dalam katalog `public`, sedangkan 47 nama di bawah belum ditemukan. Pemeriksaan ini tidak mencakup definisi kolom, constraint, indeks, fungsi, trigger, RLS, grant, atau efek data. Migrasi yang hanya mengubah objek lama tidak dinilai dengan pemeriksaan keberadaan tabel.

- `accounting_entities` — `20270417000000_accounting_foundation.sql`
- `accounting_entity_units` — `20270417000000_accounting_foundation.sql`
- `accounting_accounts` — `20270417000000_accounting_foundation.sql`
- `accounting_funds` — `20270417000000_accounting_foundation.sql`
- `accounting_periods` — `20270417000000_accounting_foundation.sql`
- `accounting_journals` — `20270417000000_accounting_foundation.sql`
- `accounting_journal_lines` — `20270417000000_accounting_foundation.sql`
- `accounting_requests` — `20270417000000_accounting_foundation.sql`
- `accounting_spp_rules` — `20270418000000_accounting_spp_posting_rules.sql`
- `accounting_source_links` — `20270418000000_accounting_spp_posting_rules.sql`
- `accounting_report_templates` — `20270419000000_accounting_financial_reports.sql`
- `accounting_report_mappings` — `20270419000000_accounting_financial_reports.sql`
- `accounting_cashflow_tags` — `20270419000000_accounting_financial_reports.sql`
- `accounting_report_runs` — `20270419000000_accounting_financial_reports.sql`
- `accounting_bank_reconciliations` — `20270421000000_accounting_bank_reconciliation.sql`
- `accounting_bank_lines` — `20270421000000_accounting_bank_reconciliation.sql`
- `accounting_donation_rules` — `20270422000000_accounting_donation_posting.sql`
- `accounting_donation_links` — `20270422000000_accounting_donation_posting.sql`
- `accounting_suppliers` — `20270424000000_accounting_payables.sql`
- `accounting_payables` — `20270424000000_accounting_payables.sql`
- `accounting_payable_events` — `20270424000000_accounting_payables.sql`
- `accounting_fixed_assets` — `20270425000000_accounting_fixed_assets.sql`
- `accounting_fixed_asset_events` — `20270425000000_accounting_fixed_assets.sql`
- `accounting_budget_mappings` — `20270426000000_accounting_budget_comparison.sql`
- `accounting_fund_rules` — `20270427000000_accounting_fund_controls.sql`
- `accounting_expense_rules` — `20270428000000_accounting_expense_posting.sql`
- `accounting_expense_links` — `20270428000000_accounting_expense_posting.sql`
- `accounting_cooperative_rules` — `20270429000000_accounting_cooperative_posting.sql`
- `accounting_cooperative_links` — `20270429000000_accounting_cooperative_posting.sql`
- `accounting_spp_advance_applications` — `20270430000000_accounting_spp_advance_application.sql`
- `accounting_inventory_links` — `20270502000000_accounting_inventory_valuation.sql`
- `accounting_bank_match_lines` — `20270507000000_accounting_bank_group_matching.sql`
- `accounting_cost_centers` — `20270510000000_accounting_dimensions.sql`
- `accounting_projects` — `20270510000000_accounting_dimensions.sql`
- `accounting_presentation_policies` — `20270512000000_accounting_psak118_presentation.sql`
- `accounting_presentation_accounts` — `20270512000000_accounting_psak118_presentation.sql`
- `accounting_tax_rules` — `20270513000000_accounting_tax_register.sql`
- `accounting_tax_entries` — `20270513000000_accounting_tax_register.sql`
- `accounting_tax_settlements` — `20270513000000_accounting_tax_register.sql`
- `accounting_tax_voids` — `20270514000000_accounting_tax_corrections.sql`
- `accounting_management_measures` — `20270516000000_accounting_management_measures.sql`
- `academic_diniyah_rules` — `20270518000000_diniyah_assessment_rules.sql`
- `tahfidz_exam_rubrics` — `20270520000000_tahfidz_exam_rubrics.sql`
- `tahfidz_exam_assessments` — `20270520000000_tahfidz_exam_rubrics.sql`
- `student_savings_programs` — `20270521000000_student_savings.sql`
- `student_savings_movements` — `20270521000000_student_savings.sql`
- `student_savings_requests` — `20270521000000_student_savings.sql`

## Pembanding staging VQE

Ledger VQE `vqemuyzveuirlkvdggjd` memuat 214 versi dan seluruh nama cocok dengan source yang diperiksa. Semua 47 nama tabel yang belum ditemukan di PTSAS juga ditemukan dalam katalog `public` VQE. Pemeriksaan ini membaca metadata saja. Kesamaan nama dan keberadaan tabel belum membuktikan kesamaan definisi atau keamanan promosi data.

Seluruh 191 tabel public PTSAS dan 238 tabel public VQE mengaktifkan serta memaksa RLS. Tidak ada izin SELECT efektif untuk `anon`. Izin SELECT efektif untuk `authenticated` ditemukan pada `candidate_documents`, `candidates`, `profiles`, `tenants`, dan `user_profiles` di kedua proyek. Pemeriksaan izin tabel tidak menggantikan pengujian kebijakan RLS dan fungsi RPC dengan akun uji.

### Sidik katalog PTSAS dan VQE

[SQL baca-saja](PTSAS_VQE_CATALOG_FINGERPRINT_READ_ONLY.sql) membandingkan sidik metadata objek non-ekstensi pada `public` dan `private`. Hasil 18 Desember tercatat di bawah. Arah tambahan mengikuti VQE.

| Jenis | PTSAS | VQE | Hanya VQE | Hanya PTSAS | Nama sama, sidik berbeda |
| --- | ---: | ---: | ---: | ---: | ---: |
| column | 2161 | 2628 | 467 | 0 | 0 |
| constraint | 1789 | 2222 | 433 | 0 | 1 |
| function | 306 | 398 | 92 | 0 | 40 |
| index | 736 | 937 | 201 | 0 | 0 |
| policy | 6 | 6 | 0 | 0 | 0 |
| relation | 195 | 242 | 47 | 0 | 0 |
| relation_privileges | 191 | 238 | 47 | 0 | 0 |
| schema | 2 | 2 | 0 | 0 | 0 |
| sequence | 4 | 4 | 0 | 0 | 0 |
| trigger | 99 | 133 | 34 | 0 | 0 |

Perbedaan constraint pada nama yang sama

- `public.communication_announcements.communication_announcements_target_audience_check`

Fungsi dengan nama yang sama dan sidik berbeda

- `public.academic_report_score_snapshot(uuid, uuid, date, date, numeric)`
- `public.assert_tenant_communication_actor(uuid, uuid)`
- `public.assert_tenant_crm_actor(uuid, uuid, text)`
- `public.assign_hris_shift(uuid, uuid, uuid, uuid, date, date, uuid, uuid)`
- `public.assign_tenant_academic_class_unit(uuid, uuid, text, text, uuid, uuid)`
- `public.assign_tenant_boarding_location_unit(uuid, uuid, text, text, text, uuid, uuid)`
- `public.cancel_hris_shift_assignment(uuid, uuid, uuid, uuid)`
- `public.checkout_cooperative_wallet_sale(uuid, uuid, uuid, jsonb, uuid)`
- `public.claim_guardian_account_invitation(bytea, uuid, text)`
- `public.communication_announcement_recipient_user_ids(uuid, text)`
- `public.consume_finance_proof_upload_rate_limit(uuid, text, integer)`
- `public.create_communication_direct_message(uuid, uuid, uuid, text, text, text, uuid)`
- `public.create_communication_ticket(uuid, uuid, text, text, text, text, uuid)`
- `public.create_healthcare_medicine(uuid, uuid, jsonb)`
- `public.create_healthcare_visit(uuid, uuid, jsonb)`
- `public.create_hris_shift_template(uuid, uuid, uuid, text, smallint, time without time zone, time without time zone, smallint, uuid)`
- `public.create_tenant_finance_bills(uuid, uuid, text, jsonb, uuid)`
- `public.deactivate_hris_shift_template(uuid, uuid, uuid, uuid)`
- `public.get_tenant_academic_class_page(uuid, uuid, text, boolean, text, uuid, text, text, text, integer)`
- `public.get_tenant_academic_roster_page(uuid, uuid, text, boolean, text, uuid, text, text, uuid, integer)`
- `public.get_tenant_unmapped_academic_classes(uuid, uuid, text, integer, integer)`
- `public.guardian_can_access_student(uuid, uuid, uuid)`
- `public.import_legacy_ga_assets(uuid, uuid, text, jsonb)`
- `public.import_legacy_master_data_student_with_actor(uuid, jsonb, jsonb, boolean, uuid)`
- `public.laundry_request_fingerprint(jsonb)`
- `public.link_existing_guardian_account(uuid, uuid, uuid, uuid)`
- `public.list_tenant_crm_contacts_page(uuid, uuid, text, text, text, text, timestamp with time zone, uuid, integer)`
- `public.list_tenant_crm_interactions_page(uuid, uuid, text, uuid, timestamp with time zone, uuid, integer)`
- `public.manage_ga_facility(uuid, uuid, jsonb)`
- `public.manage_tenant_crm_contact(uuid, uuid, text, uuid, uuid, text, jsonb)`
- `public.record_tahfidz_daily_targets_bulk(uuid, uuid[], date, date, numeric, numeric, text, text, uuid, text, uuid)`
- `public.record_tenant_crm_interaction(uuid, uuid, text, uuid, uuid, jsonb)`
- `public.reject_cooperative_supplier_request_mutation()`
- `public.reject_crm_immutable_mutation()`
- `public.save_tenant_laundry_settings(uuid, uuid, numeric, bigint, uuid)`
- `public.transition_communication_direct_message(uuid, uuid, uuid, text, uuid)`
- `public.transition_communication_ticket(uuid, uuid, uuid, text, uuid)`
- `public.transition_tenant_laundry_order(uuid, uuid, uuid, text, uuid)`
- `public.upsert_communication_template(uuid, uuid, uuid, text, text, text, uuid)`
- `public.validate_legacy_master_data_student_relationships(uuid, jsonb)`

Sidik fungsi mencakup definisi, pemilik, dan izin eksekusi efektif untuk tiga peran. Tinjau definisi dan perilaku fungsi pada salinan terisolasi sebelum mengambil keputusan. Sidik katalog tidak membuktikan data, konfigurasi layanan, atau keberhasilan pemulihan.

Dari 40 fungsi dengan sidik berbeda, seluruhnya memiliki pemilik dan izin eksekusi efektif yang sama untuk peran yang diperiksa. Setelah penggantian rangkaian spasi dengan satu spasi, 37 definisi memiliki hash sama. Normalisasi teks ini belum membuktikan kesetaraan perilaku. Tiga fungsi masih berbeda.

- `public.academic_report_score_snapshot(uuid, uuid, date, date, numeric)`
- `public.communication_announcement_recipient_user_ids(uuid, text)`
- `public.create_tenant_finance_bills(uuid, uuid, text, jsonb, uuid)`

Peninjauan definisi tiga fungsi menunjukkan perubahan berikut.

- Penilaian akademik di VQE membaca ambang aturan Diniyah yang sesuai tenant dan mata pelajaran.
- Penerima pengumuman di VQE mencakup sasaran kelas santri dan wali dengan pemeriksaan relasi aktif.
- Penerbitan tagihan di VQE menangani jatuh tempo, jenis pembayaran SPP, dan unit santri.

Constraint sasaran pengumuman pada VQE menerima pola sasaran kelas tambahan. PTSAS masih memuat daftar nilai lama. Tinjau perubahan fungsi dan constraint ini bersama alur terkait sebelum promosi.

## Batas bukti dan langkah berikut

1. Cocokkan definisi objek, grant, RLS, fungsi, dan efek data dengan source pada salinan terisolasi. Tinjau khusus tiga entri tanpa nama. Jangan mengubah ledger berdasarkan nama atau keberadaan tabel saja.
2. Ikuti [rencana pencadangan dan uji pemulihan](PTSAS_BACKUP_RESTORE_REHEARSAL_2026-12-15.md). Belum ada bukti pemulihan cadangan Production aktual dalam pemeriksaan ini. Cadangan database, objek Storage, konfigurasi Auth, dan layanan perlu cakupan yang sesuai.
3. Uji urutan 36 migrasi pada hasil pemulihan dan bandingkan katalog serta alur simpan-baca lintas peran dan tenant. Tinjau efek migrasi dan rencana pemulihan sebelum promosi.
4. Jalankan preflight baca-saja ulang sebelum penerapan yang disetujui. Snapshot ini dapat berubah setelah waktu pemeriksaan.

Hasil ini belum menyatakan Production siap menerima migrasi. Penggabungan kode GitHub tidak membuktikan skema Production telah diterapkan.

## Bukti pemulihan lokal terisolasi

Pada 18 Desember, snapshot baca-saja PostgreSQL PTSAS dibuat dalam arsip AES-GCM dengan kunci yang dilindungi Windows DPAPI. Cakupannya meliputi skema `public`, `private`, `auth`, `storage`, dan `supabase_migrations`. Sidik SHA-256 arsip terenkripsi adalah `280b194fa93b963ee74e213171229851ce538174ed70adc7db6a50a7329d8ce3`.

Pemulihan ke PostgreSQL lokal terisolasi mencocokkan sidik data 229 tabel, relasi, constraint, kebijakan RLS, peran, serta definisi fungsi. Definisi kolom cocok. Sebanyak 70 posisi fisik kolom berubah setelah pemulihan karena kolom terhapus tidak dipertahankan dalam urutan fisik. Pemeriksaan ini tidak membuktikan konfigurasi layanan Auth atau pemulihan layanan Supabase secara menyeluruh.

Inventaris Storage pada snapshot berisi empat bucket dan nol objek. Sidik inventaris bucket dan objek cocok dengan pembacaan ulang Production. Tidak ada isi objek untuk diuji pada snapshot ini. Cadangan dan kunci disimpan di luar repository dengan akses lokal terbatas. Pemulihan kunci DPAPI memerlukan konteks pengguna Windows yang sesuai.

Tidak ada perubahan pada Production. Uji urutan migrasi dan alur aplikasi pada salinan terisolasi masih diperlukan sebelum promosi.

## Hasil latihan lanjutan 18 Desember

Snapshot terenkripsi di atas dipulihkan lagi ke PostgreSQL loopback yang terisolasi. Pada salinan tersebut, 38 migrasi dari `20270417000000` sampai `20270524000000` berhasil dijalankan berurutan dan ledger mencapai 216 versi. Instans uji dihentikan dan direktori pemulihannya dibersihkan.

Sidik semua tabel lama dibandingkan dengan zona waktu UTC. Dua tabel menerima kolom baru, yaitu `public.communication_announcements` dan `public.finance_bills`. Setelah kolom baru dikeluarkan dari perbandingan, nilai kolom lama keduanya tetap cocok. Sidik `public.finance_ledger` dan tabel lama lainnya juga cocok. Ledger migrasi bertambah sesuai rencana. Hasil ini mencakup snapshot yang diuji dan tidak menjamin data Production yang berubah setelah snapshot.

VQE staging menerima dua migrasi tambahan `20270523000000` dan `20270524000000` setelah latihan rollback, pemeriksaan hash source, ledger, dan izin fungsi. Ledger VQE kini cocok dengan 216 berkas source. Uji transaksi sintetis yang di-rollback lulus 11 pemeriksaan kehadiran Asrama dan satu skenario setoran Tabungan Santri. Tiga fungsi baru hanya dapat dieksekusi oleh `service_role` di antara peran API yang diperiksa.

Preview PR #350 di Hostinger melayani commit `4fc16fcd08dbdaa713e5818d6d5b36e0cd21b058`. Pemeriksaan HTTP kesehatan hidup dan siap mengembalikan 200; permintaan anonim ke pratinjau seleksi PPDB ditolak dengan 401. CI GitHub berhasil. Uji antarmuka terautentikasi untuk pratinjau PPDB masih perlu dilakukan sebelum menyatakan alur pengguna terverifikasi.

Production tetap pada 178 versi saat snapshot. Tidak ada migrasi yang diterapkan ke Production dalam pemeriksaan ini. Sebelum penerapan, tim penerapan perlu memeriksa ulang ledger, cadangan, kesesuaian konfigurasi layanan, serta alur pengguna pada lingkungan tujuan.
# Pemeriksaan ledger PTSAS 18 Desember 2026

Pembacaan melalui konektor Supabase menemukan 178 versi migrasi pada PTSAS. Pada source yang mencakup PR #349 terdapat 216 berkas migrasi. Seluruh versi ledger ditemukan pada source dan 38 versi source belum tercatat pada ledger. Nama untuk versi `20261205000000`, `20261206000000`, dan `20270118000000` tidak dikembalikan konektor sehingga kecocokan nama ketiganya belum dapat dibuktikan.

Versi pertama yang belum tercatat adalah `20270417000000`. Versi terakhir source pada pemeriksaan ini adalah `20270524000000`. Kesamaan versi dan nama tidak membuktikan kesamaan DDL atau isi data. Hasil ini belum menjadi izin menerapkan migrasi.

Sebelum penerapan, perbarui inventaris katalog dan kebijakan akses, tinjau urutan serta dampak setiap migrasi, dan buktikan pemulihan cadangan terenkripsi di lingkungan terisolasi termasuk cakupan Auth dan Storage. Rehearsal sintetis dalam CI tidak membuktikan pemulihan cadangan Production. Tidak ada perubahan pada PTSAS dalam pemeriksaan ini.
