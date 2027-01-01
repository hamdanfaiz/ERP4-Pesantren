# Rekonsiliasi migrasi staging VQE — 1 Januari 2027

## Ringkasan dan batas pemeriksaan

Snapshot ini membaca ledger migrasi serta katalog objek schema `public` proyek staging VQE `vqemuyzveuirlkvdggjd` melalui Supabase MCP pada **2027-01-01 01:31 UTC**. Tidak ada SQL mutasi, migration, perubahan flag, atau deployment yang dijalankan. PTSAS Production tidak disentuh. Snapshot JSON hanya menyimpan pasangan versi/nama migrasi, bukan baris aplikasi.

Source migration tree berada pada `main` commit `359dfd2132f7ff3908598ebfd762a12cf2eb8432`. PR #635 yang membentuk commit itu hanya mengubah dua dokumen penerimaan; file migration tetap sama dengan checkout parent `678d78f8498be44ac4a54a9a0fa686b9ba023b7c`.

## Hasil pencocokan version/name

| Pemeriksaan | Hasil |
| --- | ---: |
| File migration source | 341 |
| Entri ledger VQE | 283 |
| Versi dan nama yang cocok | 283 |
| Entri VQE tanpa file source | 0 |
| Nama berbeda pada versi yang sama | 0 |
| Versi source di luar urutan high-water | 0 |
| Migrasi source yang belum tercatat di VQE | **58** |
| High-water VQE | `20270730000000` |

Inventaris dapat diulang secara lokal tanpa koneksi database:

```powershell
node scripts/compare-ptsas-migration-inventory.mjs scripts/fixtures/vqe-migration-ledger-2027-01-01.json
```

- Source inventory SHA-256: `6f8cae524fb3c6198eab3d7380044210e3548770a801aa1fa17dc02051d46f22`
- 58 migration SQL pending SHA-256 setelah normalisasi LF: `4b695f65bc3dfc3347531ea21eb92eac316c992f5e692d07aad1b3483a1bede6`

### Versi yang belum tercatat

| Versi | Nama | File |
| --- | --- | --- |
| 20270731000000 | `document_letter_versions` | `20270731000000_document_letter_versions.sql` |
| 20270801000000 | `boarding_visit_space_capacity` | `20270801000000_boarding_visit_space_capacity.sql` |
| 20270802000000 | `ga_procurement_workflow` | `20270802000000_ga_procurement_workflow.sql` |
| 20270803000000 | `ga_kitchen_planning` | `20270803000000_ga_kitchen_planning.sql` |
| 20270804000000 | `tenant_letter_templates` | `20270804000000_tenant_letter_templates.sql` |
| 20270805000000 | `document_letter_approval_imprints` | `20270805000000_document_letter_approval_imprints.sql` |
| 20270806000000 | `document_letter_unit_letterheads` | `20270806000000_document_letter_unit_letterheads.sql` |
| 20270807000000 | `accounting_report_source_ledger` | `20270807000000_accounting_report_source_ledger.sql` |
| 20270808000000 | `printable_card_history` | `20270808000000_printable_card_history.sql` |
| 20270809000000 | `document_letter_signatories` | `20270809000000_document_letter_signatories.sql` |
| 20270810000000 | `academic_report_publication_identity` | `20270810000000_academic_report_publication_identity.sql` |
| 20270811000000 | `academic_report_templates` | `20270811000000_academic_report_templates.sql` |
| 20270812000000 | `printable_card_reprints` | `20270812000000_printable_card_reprints.sql` |
| 20270813000000 | `accounting_monthly_report_activity` | `20270813000000_accounting_monthly_report_activity.sql` |
| 20270814000000 | `finance_bill_email_history` | `20270814000000_finance_bill_email_history.sql` |
| 20270815000000 | `separate_kitchen_consumables` | `20270815000000_separate_kitchen_consumables.sql` |
| 20270816000000 | `printable_card_custom_artwork` | `20270816000000_printable_card_custom_artwork.sql` |
| 20270817000000 | `kitchen_inventory_categories` | `20270817000000_kitchen_inventory_categories.sql` |
| 20270818000000 | `document_letter_published_letterhead` | `20270818000000_document_letter_published_letterhead.sql` |
| 20270819000000 | `printable_card_design_library` | `20270819000000_printable_card_design_library.sql` |
| 20270820000000 | `wallet_card_designs` | `20270820000000_wallet_card_designs.sql` |
| 20270821000000 | `dashboard_widget_preferences` | `20270821000000_dashboard_widget_preferences.sql` |
| 20270822000000 | `communication_privacy_requests` | `20270822000000_communication_privacy_requests.sql` |
| 20270823000000 | `fleet_scoped_asset_actions` | `20270823000000_fleet_scoped_asset_actions.sql` |
| 20270824000000 | `academic_report_print_layout` | `20270824000000_academic_report_print_layout.sql` |
| 20270825000000 | `bill_email_delivery_status` | `20270825000000_bill_email_delivery_status.sql` |
| 20270826000000 | `accounting_report_mapping_diagnostics` | `20270826000000_accounting_report_mapping_diagnostics.sql` |
| 20270827000000 | `kitchen_actual_production` | `20270827000000_kitchen_actual_production.sql` |
| 20270828000000 | `academic_report_workspace_paging` | `20270828000000_academic_report_workspace_paging.sql` |
| 20270829000000 | `accounting_journal_pagination` | `20270829000000_accounting_journal_pagination.sql` |
| 20270830000000 | `accounting_donation_source_pages` | `20270830000000_accounting_donation_source_pages.sql` |
| 20270831000000 | `accounting_fixed_asset_report_pages` | `20270831000000_accounting_fixed_asset_report_pages.sql` |
| 20270901000000 | `accounting_restricted_fund_report_pages` | `20270901000000_accounting_restricted_fund_report_pages.sql` |
| 20270902000000 | `accounting_fixed_asset_report_revision` | `20270902000000_accounting_fixed_asset_report_revision.sql` |
| 20270903000000 | `accounting_release_report_pages` | `20270903000000_accounting_release_report_pages.sql` |
| 20270904000000 | `finance_bill_portal_reminders` | `20270904000000_finance_bill_portal_reminders.sql` |
| 20270905000000 | `ga_fleet_trip_register` | `20270905000000_ga_fleet_trip_register.sql` |
| 20270906000000 | `ga_asset_maintenance_register` | `20270906000000_ga_asset_maintenance_register.sql` |
| 20270906120000 | `accounting_expense_duplicate_index_cleanup` | `20270906120000_accounting_expense_duplicate_index_cleanup.sql` |
| 20270907000000 | `accounting_payable_procurement_link` | `20270907000000_accounting_payable_procurement_link.sql` |
| 20270908000000 | `accounting_facilities_inventory_scope` | `20270908000000_accounting_facilities_inventory_scope.sql` |
| 20270909000000 | `boarding_counseling_confidential_sessions` | `20270909000000_boarding_counseling_confidential_sessions.sql` |
| 20270910000000 | `boarding_counseling_case_access_scope` | `20270910000000_boarding_counseling_case_access_scope.sql` |
| 20270911000000 | `boarding_counseling_explicit_case_counselors` | `20270911000000_boarding_counseling_explicit_case_counselors.sql` |
| 20270912000000 | `boarding_counseling_case_outputs` | `20270912000000_boarding_counseling_case_outputs.sql` |
| 20270913000000 | `boarding_counseling_private_attachments` | `20270913000000_boarding_counseling_private_attachments.sql` |
| 20270914000000 | `boarding_counseling_pre_session_consent` | `20270914000000_boarding_counseling_pre_session_consent.sql` |
| 20270915000000 | `boarding_counseling_corrections_and_monthly_review` | `20270915000000_boarding_counseling_corrections_and_monthly_review.sql` |
| 20270916000000 | `boarding_counseling_selected_summaries` | `20270916000000_boarding_counseling_selected_summaries.sql` |
| 20270917000000 | `boarding_counseling_private_read_order` | `20270917000000_boarding_counseling_private_read_order.sql` |
| 20270918000000 | `communication_ticket_transition_replay` | `20270918000000_communication_ticket_transition_replay.sql` |
| 20270919000000 | `library_fine_assessment_and_finance_link` | `20270919000000_library_fine_assessment_and_finance_link.sql` |
| 20270920000000 | `deterministic_conflicts_http_409` | `20270920000000_deterministic_conflicts_http_409.sql` |
| 20270921000000 | `marketplace_order_category_snapshot` | `20270921000000_marketplace_order_category_snapshot.sql` |
| 20270922000000 | `boarding_gate_event_import` | `20270922000000_boarding_gate_event_import.sql` |
| 20270923000000 | `marketplace_public_storefront` | `20270923000000_marketplace_public_storefront.sql` |
| 20270924000000 | `users_monthly_access_review` | `20270924000000_users_monthly_access_review.sql` |
| 20270925000000 | `communication_ticket_assignment` | `20270925000000_communication_ticket_assignment.sql` |

Snapshot asal: [`vqe-migration-ledger-2027-01-01.json`](../../../scripts/fixtures/vqe-migration-ledger-2027-01-01.json). Tabel metadata itu dapat direkonsiliasi dengan source file lewat comparator di atas. Kecocokan version/name tidak membuktikan DDL aktual sama dengan source atau bahwa tidak ada perubahan manual di luar ledger.

## Bukti schema target

Daftar tabel Supabase untuk schema `public` pada waktu pemeriksaan tidak memuat **45 dari 45 nama tabel yang dideklarasikan oleh migration pending**. Ini memperkuat bahwa ketertinggalan ledger berpengaruh pada schema yang sedang disajikan, bukan hanya perbedaan nama migration.

Objek yang tidak ditemukan:

- `academic_report_templates`
- `boarding_counseling_attachments`
- `boarding_counseling_case_counselors`
- `boarding_counseling_case_summary_events`
- `boarding_counseling_consent_events`
- `boarding_counseling_consent_requests`
- `boarding_counseling_events`
- `boarding_counseling_monthly_access_reviews`
- `boarding_counseling_session_corrections`
- `boarding_counseling_sessions`
- `boarding_gate_device_events`
- `boarding_gate_devices`
- `boarding_gate_events`
- `boarding_gate_import_batches`
- `boarding_visit_space_events`
- `boarding_visit_spaces`
- `communication_privacy_request_events`
- `communication_privacy_requests`
- `document_letter_approval_imprints`
- `document_letter_signatories`
- `document_letter_template_links`
- `document_letter_template_versions`
- `document_letter_unit_letterheads`
- `document_letter_versions`
- `finance_bill_portal_reminders`
- `ga_fleet_trips`
- `ga_kitchen_events`
- `ga_kitchen_ingredients`
- `ga_kitchen_plans`
- `ga_kitchen_recipes`
- `ga_purchase_events`
- `ga_purchase_lines`
- `ga_purchase_orders`
- `ga_purchase_requests`
- `library_fine_assessments`
- `library_fine_events`
- `library_fine_policies`
- `library_fine_write_requests`
- `marketplace_public_order_request_items`
- `marketplace_public_order_requests`
- `marketplace_public_store_daily_metrics`
- `marketplace_public_store_sessions`
- `printable_card_batches`
- `printable_card_designs`
- `user_access_monthly_review_events`

Pemeriksaan hanya membandingkan nama relation. Ia belum membandingkan setiap kolom, constraint, index, fungsi, policy, trigger, atau konfigurasi bucket Storage. Tidak ada baris aplikasi yang diperiksa.

## Triage statis SQL pending

Classifier top-level `inventorySql()` yang tersedia di `scripts/inventory-ptsas-migration-risk.mjs` diterapkan pada daftar 58 file dari snapshot ini. Fungsi classifier dipakai langsung; manifest cutover PTSAS yang tertanam dalam builder file tersebut **tidak** digunakan untuk membentuk daftar VQE.

| Kategori statement top-level | Jumlah |
| --- | ---: |
| `access-control` | 306 |
| `data-write` | 7 |
| `dynamic-block` | 8 |
| `function-code` | 146 |
| `index-build` | 39 |
| `other-ddl-or-setting` | 192 |
| `schema-change` | 16 |
| `schema-change-review` | 42 |
| `trigger` | 22 |
| `unique-index` | 5 |
| **Total statement terklasifikasi** | **783** |

Klasifikasi ini hanya triage awal. Kode fungsi, trigger, dynamic SQL, dan efek runtime tidak ditafsirkan; kategori bukan penilaian “aman/tidak aman”.

Statement tulis data langsung pada waktu migrasi yang terdeteksi:

- `20270815000000_separate_kitchen_consumables.sql:19` mengubah scope inventory item yang sudah dipakai sebagai ingredient. Migrasi memasang guard terhadap purchase lines aktif dan mutasi yang sudah tertaut ke jurnal Accounting.
- `20270817000000_kitchen_inventory_categories.sql:11,22` menyalin kategori lama ke domain Kitchen lalu memetakan ulang referensi item. Baris 178 menambahkan lima kategori bawaan bagi tenant yang punya profil Admin aktif.
- `20270819000000_printable_card_design_library.sql:31` membuat atau memperbarui bucket desain kartu privat beserta limit/MIME.
- `20270911000000_boarding_counseling_explicit_case_counselors.sql:72` mengubah sesi lama dengan visibilitas `assigned_counselors` menjadi `restricted`. Tabel sesi saat ini tidak ditemukan di VQE; karena migrasi pembuatnya juga tertunda, dampak akhirnya perlu diverifikasi setelah replay berurutan.
- `20270913000000_boarding_counseling_private_attachments.sql:48` membuat atau memperbarui bucket lampiran konseling privat.

Operasi skema yang perlu diperiksa terpisah mencakup penggantian generated reference domain Kitchen (`20270817000000`), pembersihan index duplikat kondisional (`20270906120000`), dan penggantian index urutan baca konseling (`20270917000000`). Seluruh migrasi wajib tetap dijalankan dalam urutan timestamp source; jangan melewati atau menandai versi secara manual.

## Dampak fitur

Antrean mencakup versi untuk Kitchen dan pengadaan, Accounting serta laporan, dokumen/surat dan rapor, kartu, armada, pengingat tagihan, counselling, marketplace, gate CSV, dan review akses bulanan. Tabel yang tidak ada mencakup antara lain `ga_kitchen_recipes`, `ga_fleet_trips`, `academic_report_templates`, `printable_card_designs`, `document_letter_versions`, dan tabel inti konseling.

CI main sudah mengulang migration chain pada Supabase lokal terisolasi dengan fixture sintetis. Itu bukan replay atas schema/data VQE. Hasil Hostinger yang sehat dan fingerprint source yang cocok juga tidak membuktikan bahwa endpoint aplikasi memiliki schema yang diperlukan. Karena itu, 29/29 gerbang pengembangan tidak sama dengan UAT di VQE; penerimaan lembaga tetap 0/29.

## Gerbang berikutnya sebelum menerapkan ke VQE

1. Ambil manifest read-only schema aktual VQE: relation, kolom, constraint, index, fungsi, trigger, policy, privilege, dan bucket Storage. Cocokkan dengan hasil expected source tanpa membaca record bisnis.
2. Jalankan preflight checksum/urutan dan rehearsal 58 migration pada database terisolasi yang merepresentasikan high-water `20270730000000`; gunakan fixture sintetis untuk jalur Kitchen/Accounting dan validasi pembatasan konseling.
3. Tinjau statement data-write, index/column changes, policy, fungsi, trigger, Storage bucket, flag runtime, dan compatibility terhadap build Hostinger. Pastikan rollback/recovery dan backup staging terbukti sebelum jendela perubahan.
4. Terapkan satu rangkaian migration secara berurutan hanya setelah rencana staging disetujui, dengan runtime berisiko (Konseling) tetap nonaktif.
5. Konfirmasi ledger `341/341`, bandingkan ulang katalog schema, lalu jalankan UAT simpan-baca, role/tenant denial, laporan Accounting, Kitchen, cetak, fleet dan alur terkait.
6. Setelah staging cocok dengan source, kirim hasil handoff ke tim untuk pemeriksaan deployment Production. Catatan ini tidak memberikan izin untuk mengubah Production.

Saat pemeriksaan ini berakhir, belum ada migration, data, feature flag, atau deployment live yang diubah.

## Baseline fingerprint katalog VQE

Kueri baca-saja [SCHEMA_REHEARSAL_CATALOG_READ_ONLY.sql](SCHEMA_REHEARSAL_CATALOG_READ_ONLY.sql) menangkap fingerprint untuk objek non-extension dalam schema `public` dan `private`. Fixture [vqe-catalog-fingerprint-2027-01-01.json](../../../scripts/fixtures/vqe-catalog-fingerprint-2027-01-01.json) menyimpan hash per nama objek; nilainya tidak menyertakan definisi fungsi/policy maupun baris aplikasi.

| Jenis metadata | Jumlah |
| --- | ---: |
| Kolom | 2.967 |
| Constraint | 2.447 |
| Fungsi/prosedur | 521 |
| Index | 1.014 |
| Policy | 6 |
| Relasi (tabel, view, sequence, dan sejenisnya) | 273 |
| Snapshot privilege relasi | 269 |
| Schema | 2 |
| Sequence | 4 |
| Trigger | 156 |
| **Total fingerprint objek** | **7.659** |

Fixture memakai bentuk JSON yang diterima oleh `scripts/compare-schema-rehearsal-catalog.mjs`; simpan hasil query katalog baru dalam bentuk yang sama sebelum membandingkan. Snapshot ini tidak mencakup isi record, nilai sequence, extension, bucket Storage, atau konfigurasi Auth. Hash yang cocok nantinya menjadi bukti kecocokan katalog pada cakupan ini saja; bukan bukti kompatibilitas data atau keamanan alur aplikasi.

### Metadata bucket Storage

Pembacaan tambahan pada `storage.buckets` dan `pg_policies` hanya mengambil metadata. Snapshot [vqe-storage-catalog-2027-01-01.json](../../../scripts/fixtures/vqe-storage-catalog-2027-01-01.json) mencatat **5 bucket, semuanya private**: pengumuman, dokumen digital, bukti keuangan, aset perpustakaan, dan berkas PPDB. Kueri katalog tidak menemukan baris policy untuk `storage.objects`; hal ini bukan evaluasi akses endpoint, service role, atau alur aplikasi.

Bucket yang dideklarasikan dua migrasi pending tidak ada pada snapshot:
- `erp4-private-card-designs` (PNG/JPEG, batas 5 MiB), dari `20270819000000_printable_card_design_library.sql`.
- `erp4-private-counseling-attachments` (10.485.803 byte, `application/octet-stream`), dari `20270913000000_boarding_counseling_private_attachments.sql`.

Jadi baseline ini melengkapi hitungan tabel dengan konfigurasi bucket yang relevan untuk desain kartu dan lampiran konseling. Tidak ada objek Storage atau data aplikasi yang dibaca atau diubah.
