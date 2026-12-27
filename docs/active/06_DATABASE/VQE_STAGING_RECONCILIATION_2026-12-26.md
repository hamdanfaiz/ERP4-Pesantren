# Rekonsiliasi ledger migrasi VQE — 26 Desember 2026

## Ruang lingkup dan metode

Pemeriksaan ini hanya membaca ledger migrasi VQE melalui konektor Supabase dan membandingkan versi/nama dengan berkas `supabase/migrations` pada checkout aktif. Tidak ada migrasi, DDL, atau data bisnis yang diterapkan. PTSAS Production tidak disentuh.

## Hasil

| Pemeriksaan | Hasil |
| --- | ---: |
| Migrasi terdaftar pada VQE | 283 |
| Berkas migrasi pada checkout | 329 |
| Versi dan nama yang cocok persis | 283 |
| Versi terapan tanpa berkas sumber | 0 |
| Nama berbeda pada versi sama | 0 |
| Berkas lokal belum tercatat di VQE | 46 |

### Bukti yang dapat diulang

Snapshot metadata ledger VQE dan manifest hasil pembandingan tersimpan di [snapshot ledger](../../../scripts/fixtures/vqe-migration-ledger-2026-12-26.json) dan [manifest rekonsiliasi](../../../scripts/fixtures/vqe-migration-reconciliation-2026-12-26.json). Snapshot dibaca melalui Supabase MCP pada `2026-12-25 22:45 UTC` (`2026-12-26 05:45 WIB`). Jalankan pembandingan lokal tanpa koneksi database dengan:

```powershell
node scripts/compare-ptsas-migration-inventory.mjs scripts/fixtures/vqe-migration-ledger-2026-12-26.json
```

Fingerprint inventaris 329 file source adalah `f909adbbb77f5d1bd44369772edde2505ef8fab67d04f2f32281300ad70614cc`; fingerprint gabungan SQL 46 migrasi tertunda adalah `a20df8d32f3e050bbb62dac112bbc2f0f4fe1e919bda34edc4446c53269a917b`. Fingerprint ini menegaskan isi file yang direncanakan untuk rehearsal pada checkout ini; tidak membuktikan DDL live VQE atau Production sama dengan source.

Versi VQE terbaru yang terlihat adalah `20270730000000_accounting_fixed_asset_reconciliation`. Berkas lokal yang belum tercatat mulai `20270731000000_document_letter_versions` dan berakhir `20270913000000_boarding_counseling_private_attachments`.

### Verifikasi baca-saja terkini — 26 Desember 2026, 00:15 UTC

Kueri metadata lanjutan menunjukkan ledger masih berisi **283** baris; versi terendah tetap `20260603000000` dan tertinggi `20270730000000`. Kueri terarah terhadap tujuh versi berikut tidak mengembalikan baris: `20270815000000`, `20270817000000`, serta `20270909000000`–`20270913000000`. Ini mengonfirmasi migrasi pemisahan kategori Kitchen dan seluruh migrasi konseling keluaran/lampiran belum tercatat pada VQE. Pemeriksaan ini tidak mengulang ekspor 283 baris dan tidak membuktikan DDL live; kecocokan lengkap version/name tetap merujuk snapshot baca-saja pada `22:45 UTC` tanggal 25 Desember. Tidak ada migrasi, data, flag, atau Production yang diubah.

### Pembacaan ulang penuh MCP dan pencocokan worktree — 26 Desember 2026, 02:28 UTC

`list_migrations` mengembalikan ulang 283 baris. Hasil ini dibandingkan langsung dengan 329 nama file migrasi pada worktree aktif: 283 pasangan version/name tepat, nol migrasi remote-only, nol nama berbeda, dan 46 file lokal yang belum tercatat, dari `20270731000000_document_letter_versions` sampai `20270913000000_boarding_counseling_private_attachments`. Hasilnya sama dengan manifest sebelumnya, sehingga antrean 46 migrasi belum berubah. Ini tetap hanya pembacaan ledger; kesamaan DDL live, replay, atau keamanan penerapan belum dibuktikan. Tidak ada SQL mutasi atau perubahan database.

### Daftar migrasi lokal yang belum tercatat

```text
20270731000000_document_letter_versions
20270801000000_boarding_visit_space_capacity
20270802000000_ga_procurement_workflow
20270803000000_ga_kitchen_planning
20270804000000_tenant_letter_templates
20270805000000_document_letter_approval_imprints
20270806000000_document_letter_unit_letterheads
20270807000000_accounting_report_source_ledger
20270808000000_printable_card_history
20270809000000_document_letter_signatories
20270810000000_academic_report_publication_identity
20270811000000_academic_report_templates
20270812000000_printable_card_reprints
20270813000000_accounting_monthly_report_activity
20270814000000_finance_bill_email_history
20270815000000_separate_kitchen_consumables
20270816000000_printable_card_custom_artwork
20270817000000_kitchen_inventory_categories
20270818000000_document_letter_published_letterhead
20270819000000_printable_card_design_library
20270820000000_wallet_card_designs
20270821000000_dashboard_widget_preferences
20270822000000_communication_privacy_requests
20270823000000_fleet_scoped_asset_actions
20270824000000_academic_report_print_layout
20270825000000_bill_email_delivery_status
20270826000000_accounting_report_mapping_diagnostics
20270827000000_kitchen_actual_production
20270828000000_academic_report_workspace_paging
20270829000000_accounting_journal_pagination
20270830000000_accounting_donation_source_pages
20270831000000_accounting_fixed_asset_report_pages
20270901000000_accounting_restricted_fund_report_pages
20270902000000_accounting_fixed_asset_report_revision
20270903000000_accounting_release_report_pages
20270904000000_finance_bill_portal_reminders
20270905000000_ga_fleet_trip_register
20270906000000_ga_asset_maintenance_register
20270906120000_accounting_expense_duplicate_index_cleanup
20270907000000_accounting_payable_procurement_link
20270908000000_accounting_facilities_inventory_scope
20270909000000_boarding_counseling_confidential_sessions
20270910000000_boarding_counseling_case_access_scope
20270911000000_boarding_counseling_explicit_case_counselors
20270912000000_boarding_counseling_case_outputs
20270913000000_boarding_counseling_private_attachments
```

## Dampak terhadap UAT Kitchen

UAT sintetis pada VQE mencapai pemeriksaan katalog sebelum inventaris dibuat. Tenant baru memiliki referensi `ga_inventory_category:ATK` dan `ga_inventory_unit:PCS`, tetapi tidak memiliki `kitchen_inventory_category:BAHAN_PANGAN`. Ledger baca-saja mengonfirmasi `20270815000000_separate_kitchen_consumables` dan `20270817000000_kitchen_inventory_categories` belum tercatat. Jadi kegagalan seed konsisten dengan schema/migrasi VQE yang tertinggal; ini belum membuktikan perilaku runtime setelah migrasi. Harness tidak melanjutkan ke operasi stok/produksi. Dua percobaan membuat total empat tenant dan delapan akun sintetis; cleanup harness menangguhkan semuanya dan membanned sesi Auth terkait, tidak menghapus record fisiknya.

## Dampak terhadap sasaran Accounting dan cetakan

Antrean yang sama juga mencakup `20270807000000_accounting_report_source_ledger`, `20270813000000_accounting_monthly_report_activity`, `20270826000000_accounting_report_mapping_diagnostics`, halaman sumber jurnal/dana/aset, revisi laporan aset tetap, serta migrasi layout/cetak rapor dan kartu. Karena itu, tes UI/logika lokal yang lulus belum membuktikan bahwa semua kemampuan laporan dan cetakan dapat beroperasi pada VQE. Ketertinggalan migrasi dapat menjelaskan sebagian perbedaan staging; COA, jurnal terposting, pemetaan akun, izin, flag dan konfigurasi tetap perlu diperiksa sebelum menyimpulkan penyebab layar tertentu.

## Penilaian risiko

- Seluruh 283 versi yang tercatat mempunyai pasangan file dan nama yang cocok. Pemeriksaan nama/version tidak membuktikan bahwa DDL aktual sama dengan source atau tidak ada perubahan manual di luar ledger.
- Ada 46 migrasi berurutan yang belum tercatat, meliputi dokumen, kartu, Accounting, Finance, Kitchen, armada, dashboard dan konseling. Menjalankan `db push` langsung ke VQE tanpa rehearsal dapat memengaruhi banyak alur, bukan hanya kategori Kitchen.
- Pada saat penilaian risiko awal, replay belum dijalankan. Replay source 329 migrasi kemudian berhasil di PGlite dari database kosong simulasi; rincian dan batasnya dicatat di bagian akhir dokumen ini. Itu bukan replay dari snapshot VQE, perbandingan DDL Production, atau bukti restore backup. PgTAP Kitchen serta UAT sesudah migrasi belum dijalankan.

## Urutan gerbang yang disarankan

1. Cocokkan isi DDL live VQE dengan hasil migrasi dan periksa setiap berkas dalam urutan timestamp; jangan menandai ledger secara manual agar tampak sinkron.
2. Jalankan semua 46 migrasi pada database uji terisolasi dari snapshot/schema yang sesuai; jalankan preflight dan seluruh pgTAP terkait.
3. Uji migrasi duplikat/ulang, tenant isolation, ledger reconciliation, dan backup/restore terisolasi.
4. Setelah rehearsal bersih, tinjau dampak serta compatibility untuk commit aplikasi yang akan disajikan di Hostinger staging.
5. Terapkan ke VQE hanya setelah rencana dan rehearsal ditinjau. Ulangi UAT Kitchen, laporan Accounting, rapor, dokumen/kartu, serta regresi lintas modul pada commit tersebut.

Belum ada migrasi yang diterapkan ke VQE. Penerapan Production tetap berada di luar langkah ini.

### Triage statis migrasi tertunda — 26 Desember 2026, 02:36 UTC

Seluruh 46 file dari daftar ledger tertunda dipindai dengan pemisah statement SQL dan classifier top-level yang sudah ada pada `scripts/inventory-ptsas-migration-risk.mjs`. Hasil klasifikasi: 206 statement akses/privilege, 105 definisi fungsi, 35 perubahan skema yang perlu review, 14 perubahan skema lain, 7 statement tulis data, 6 blok dinamis, 5 unique index, 20 index biasa, 11 trigger, dan 129 DDL/setting lain. Angka ini menghitung statement, bukan tingkat risiko atau kelulusan migrasi.

Pemindaian statement top-level tidak menemukan `DROP TABLE`, `TRUNCATE`, atau `DELETE FROM`; terdapat satu `DROP FUNCTION` pada `20270817000000_kitchen_inventory_categories.sql`. Meskipun demikian, hasil ini **bukan** bukti tanpa efek destruktif: classifier tidak menganalisis efek isi fungsi, trigger, dynamic SQL, maupun DDL pada database yang sebenarnya. Perubahan yang memerlukan pemeriksaan manual meliputi:

- `20270815000000_separate_kitchen_consumables.sql` mengklasifikasikan stok sebagai Kitchen untuk barang yang dipakai resep. Migrasi berhenti dengan exception jika barang tersebut masih tertaut ke pengadaan `pending`, `approved`, `issued`, atau `partial`, maupun jika mutasi barang telah tertaut ke jurnal Accounting. Guard jurnal ditambahkan setelah tinjauan kompatibilitas, karena laporan sumber persediaan Accounting mengecualikan stok Kitchen; perubahan scope tanpa rekonsiliasi dapat menyembunyikan sumber jurnal historis dari laporan.
- `20270817000000_kitchen_inventory_categories.sql` menyalin kategori lama untuk bahan Kitchen, memetakan ulang referensi barang, mengganti `category_reference_domain` terhitung, dan mengganti fungsi transfer empat argumen dengan fungsi lima argumen yang meminta kategori Kitchen. Pencarian source menemukan API `src/server/supabaseGeneralAffairs.ts` dan pgTAP `supabase/tests/ga_kitchen_planning.test.sql` memakai argumen kategori; migrasi lanjutan `20270908000000_accounting_facilities_inventory_scope.sql` mempertahankan signature itu dan menolak pemindahan barang yang sudah terkait jurnal Accounting. Kesesuaian ini baru pemeriksaan statis; belum menjalankan SQL atau membuktikan data historis VQE. File ini berubah setelah snapshot ledger: hash source pada manifest pembacaan awal `7eacabe9d5625a529fe6256198d7da64dba972b51537813dcd570b2ad90b551f`; hash worktree terbaru `604d2a0879a78840cf22ab781194fcedce275461c59cb439ed8f6e6464209d8a`.
- `20270911000000_boarding_counseling_explicit_case_counselors.sql` memperbarui kasus lama tanpa penugasan konselor eksplisit agar tetap terbatas. Dampaknya pada catatan yang sudah ada perlu diuji dengan fixture sintetis sebelum fitur dibuka.
- Dua migrasi Storage memasang bucket privat dengan upsert (`20270819000000_printable_card_design_library.sql` dan `20270913000000_boarding_counseling_private_attachments.sql`). Rehearsal harus memeriksa bucket yang sudah ada, akses object dan kebijakan privasinya.
- Beberapa migrasi mengganti constraint dengan pola drop/add. Perlu cek nilai yang telah tersimpan sebelum constraint baru dipasang; ledger saja tidak membuktikan data lolos constraint.

Temuan ini memperjelas prasyarat audit, tetapi tidak meluluskan replay atau penerapan. Tidak ada migrasi yang dijalankan, perubahan database, aktivasi flag, atau perubahan Production pada triage ini.

`npm run test:migration-preflight` diulang setelah triage dan lulus: pemeriksaan version/name/SQL lineage, parsing SQL, duplikasi/versi tak dikenal, TLS, dan query baca-saja. Hasil ini tidak menjalankan 46 migrasi, tidak memeriksa nested function behavior, dan tidak menggantikan pgTAP atau rehearsal pada database terisolasi.

Manifest rekonsiliasi lokal kemudian diperbarui dengan fingerprint 329 file source dan gabungan SQL tertunda per `2026-12-26T02:45:33Z`; verifikasi menghasilkan 46 file tertunda dan nol hash mismatch. Snapshot ledger 283 baris tetap berasal dari observasi sebelumnya, dengan isi yang dikonfirmasi ulang via MCP pada `2026-12-26T02:28Z`. Pembaruan fingerprint tidak mengubah atau membaca ulang database.

### Prasyarat UAT dashboard/sidebar — 26 Desember 2026, 02:52 UTC

Runner navigasi aplikasi lokal yang memakai VQE berhenti di awal karena `GET /api/dashboard/layout` mengembalikan 503. Query metadata baca-saja ke `information_schema.columns` mengembalikan nol baris untuk `public.profiles.dashboard_layout`; migrasi pembentuk kolom `20270821000000_dashboard_widget_preferences` belum tercatat. Ini adalah penyebab schema yang konsisten dengan 503 endpoint. `npm run test:ui-copy` tetap lulus untuk hirarki label/grup pada source, tetapi bukan UAT end-to-end. Runner keluar melalui `finally` tanpa error cleanup, sehingga fixture sintetis yang dibuatnya diisolasi oleh helper. UAT aplikasi belum melanjutkan ke modul/tab lain; database tidak dimigrasikan.

### Cross-check metadata kegagalan modul — 26 Desember 2026, 03:31 UTC

Query `SELECT` baca-saja melalui konektor Supabase staging memeriksa ledger migrasi, katalog fungsi, relasi, dan kolom yang dipanggil source. Query tidak membaca baris aplikasi dan tidak mengubah VQE.

- Dari 10 versi yang diperiksa langsung, hanya `20270309000000_academic_report_card` dan `20270621000000_scheduled_bill_email` tercatat cocok. Delapan versi yang diperiksa tidak tercatat. Ledger lengkap sebelumnya juga menunjukkan migrasi riwayat email `20270814000000_finance_bill_email_history` belum ada.
- Objek yang ditemukan: `academic_report_cards`, `finance_bill_email_jobs`, dan fungsi `finance_bill_email_list`.
- Objek yang belum ditemukan: RPC `get_academic_report_workspace_page`, `finance_bill_email_history`, `finance_bill_portal_list`, `list_tenant_letter_templates`, `ga_kitchen_mutate`, dan `record_ga_fleet_trip`; tabel `finance_bill_portal_reminders`, `document_letter_template_versions`, `communication_privacy_requests`, `ga_fleet_trips`, `ga_kitchen_recipes`, `ga_kitchen_ingredients`, `ga_kitchen_plans`, dan `ga_kitchen_events`; serta kolom `ga_inventory_items.inventory_scope`.
- Pemetaan source yang konsisten dengan temuan: rapor memakai RPC paging pada `20270828000000`; riwayat email memakai RPC dari `20270814000000`; pengingat portal memakai `20270904000000`; template surat memakai `20270804000000`; tabel/kolom dan writer Kitchen memakai `20270815000000` serta `20270817000000`; daftar hak data memakai `20270822000000`; dan perjalanan armada memakai `20270905000000`. `20270908000000` juga menambah scope inventaris yang dipakai Facilities dan aturan lintas Kitchen.
- Karena dependency tersebut tidak ada, kegagalan endpoint UAT sebelumnya untuk rapor, riwayat/pengingat tagihan, Kitchen, Fleet, Facilities, permintaan hak data, serta template surat punya prasyarat skema yang terkonfirmasi. Status HTTP saja belum membuktikan penyebab setiap respons; detail respons SQL tidak direkam, dan migrasi yang tidak tercatat bukan izin untuk menerapkannya langsung.

Percobaan awal dari worktree tanpa konfigurasi target VQE berhenti sebelum membuat fixture. Setelah harness diarahkan ke berkas `.env` VQE yang sudah diberikan pengguna tanpa mencetak nilainya, pengulangan browser berjalan. Runner diperbaiki agar kegagalan mencatat metode HTTP beserta path tanpa mencetak isi respons.

### UAT dan cleanup fixture navigasi — 26 Desember 2026, 03:43 UTC

Runner aplikasi lokal ke VQE berhasil membuka Dashboard dengan fallback layout bawaan, lalu mencatat 8 modul gagal. Semua kegagalan yang tercatat adalah request `GET`: Boarding `/api/boarding/visits` (404); Academic `/api/academic/report-cards` (404); Finance `/api/finance/bill-email` dan `/api/finance/bill-portal` (404); Communications `/api/communication/privacy-requests` (503); Kitchen `/api/ga/kitchen` (400 dan 404); Fleet `/api/ga/fleet/trips` (404); Facilities `/api/ga/assets-snapshot` (400); Dokumen Digital `/api/document-letter-templates` (503). Runner exit 1 sesuai kontrak setelah pass diagnostik menemukan kegagalan; ini bukan hasil UAT lulus.

Kueri baca-saja terpisah mengonfirmasi RPC/table/column yang belum ada sesuai dependensi route: `boarding_visit_snapshot_with_spaces`, RPC workspace rapor berpaging, RPC riwayat dan portal pengingat tagihan, fungsi/tabel template surat, fungsi/tabel permintaan hak data, tabel/fungsi Kitchen dan Fleet, serta `ga_inventory_items.inventory_scope`. Migrasi yang menjadi prasyarat sudah dipetakan di bagian cross-check sebelumnya. Status route saja tidak cukup untuk membuktikan penyebab; katalog menguatkan migration gap, dan tidak ada migrasi yang diterapkan.

Cleanup harness terverifikasi dengan query baca-saja: tenant navigasi sintetis terbaru `suspended`, 8 profil `suspended`, tidak ada profil aktif, dan seluruh 8 akun Auth terkait diblokir. Record sintetis tidak dihapus permanen. Tidak ada perubahan Production.

### Replay source penuh dalam PGlite — 26 Desember 2026

Sebagai langkah rehearsal lokal, semua 329 file migration source aktif diterapkan dalam urutan timestamp pada PGlite 0.5.11 in-memory, dari database kosong yang meniru role dan subset objek Supabase yang dipakai migration. Replay selesai tanpa error. Katalog hasil: 296 tabel `public`, 296 RLS aktif, 296 FORCE RLS, 6 policy, 600 fungsi, dan 7 bucket simulasi. Helper sementara serta perintah lengkap dicatat pada [pembaruan penerimaan V2](../00_PRODUCT/V2_ACCEPTANCE_UPDATE_2026-12-26.md).

Hasil tersebut memberi bukti tambahan bahwa seluruh rangkaian source dapat dieksekusi berurutan oleh PGlite pada baseline simulasi. Ia tidak memverifikasi kompatibilitas penuh Supabase/PostgreSQL, data yang sudah ada pada VQE, trigger serta Storage sebenarnya, pgTAP, backup/restore, atau DDL Production. Karena VQE masih memiliki 46 migration file yang belum tercatat, rehearsal pada baseline yang mewakili keadaan VQE dan UAT sesudah migrasi tetap diperlukan sebelum perubahan staging dipertimbangkan. Tidak ada database remote yang dihubungi atau diubah dalam replay ini.

### Pembacaan ulang ledger setelah penambahan migrasi konseling — 26 Desember 2026

Daftar migrasi VQE dibaca ulang melalui MCP. Hasilnya tetap 283 versi, dengan versi tertinggi `20270730000000_accounting_fixed_asset_reconciliation`. Checkout aktif berisi 332 file; ada **49 migrasi source yang belum tercatat** pada rentang `20270731000000_document_letter_versions` hingga `20270916000000_boarding_counseling_selected_summaries`. Tiga migrasi konseling `20270914000000`–`20270916000000` ditambahkan setelah snapshot 329 file/46 migrasi pada bagian terdahulu. Dengan demikian hitungan 46 di snapshot tersebut adalah hasil pemeriksaan historis, bukan antrean terkini.

Migrasi `20270821000000_dashboard_widget_preferences` belum ada di ledger maupun katalog kolom VQE. Pemeriksaan HTTP memperjelas bahwa GET layout berhasil dengan fallback bawaan, sedangkan PUT yang menyimpan preferensi gagal karena kolom opsional itu belum ada. Saya tidak menerapkan migrasi tunggal: antarmuka MCP `apply_migration` tidak menyediakan nomor versi source, CLI Supabase tidak tersedia di PATH checkout ini, dan 48 migrasi sebelum/sesudahnya belum direkonsiliasi terhadap DDL live VQE. Menyisipkan versi baru di luar antrean dapat membuat ledger tidak sesuai urutan source. Tidak ada migration, DDL, data, flag, atau Production yang diubah.

### Supabase CLI dry-run VQE — 26 Desember 2026

Supabase CLI `3.8.0` berhasil dijalankan melalui `npx`. Dengan guard project ref dan username pooler yang memverifikasi target VQE, `db push --dry-run --skip-vault` berhasil membaca ledger serta membandingkannya dengan source. CLI menyatakan **tepat 49 file migrasi** akan dipush: `20270731000000_document_letter_versions` sampai `20270916000000_boarding_counseling_selected_summaries`, sama dengan perbandingan lokal. Dry-run tidak mengirim migrasi dan Vault sync dilewati. Tidak ada schema, data, ledger, flag, atau Production yang berubah.

Hasil ini mengonfirmasi antrean CLI, tetapi belum merupakan persetujuan atau eksekusi. Sebelum push staging, perlu meninjau prasyarat data aktual untuk migrasi yang memiliki guard, memakai jalur resmi berurutan, lalu memeriksa hasil dan menjalankan UAT Hostinger yang memakai VQE.

### Pembacaan ulang ledger dan source setelah migrasi privasi konseling — 27 Desember 2026

`list_migrations` untuk VQE melalui MCP menghasilkan 283 entri, terakhir `20270730000000_accounting_fixed_asset_reconciliation`. Perbandingan baca-saja dengan `supabase/migrations` pada PR #623 menemukan 333 file source dan 50 versi yang belum ada di ledger VQE, dari `20270731000000_document_letter_versions` sampai `20270917000000_boarding_counseling_private_read_order`. Semua 283 pasangan versi/nama yang tercatat cocok; tidak ada versi remote-only. Snapshot 332 file/49 tertunda pada bagian sebelumnya telah superseded oleh penghitungan ini.

CI database tests dan synthetic replay pada source head `3a34a993...` selesai sukses di lingkungan lokal terisolasi. Hasil itu mendukung urutan dan eksekusi source pada fixture, tetapi tidak memeriksa data existing VQE atau membuktikan prasyarat operasional seluruh 50 migrasi. Tidak ada migrasi, data, flag, atau Production yang diubah dalam pemeriksaan ini. Antrean ini belum diterapkan; UAT modul yang memerlukan objek setelah `20270730000000` belum dapat dinyatakan lulus di VQE.
### Pembacaan ulang ledger VQE setelah replay tiket komunikasi — 27 Desember 2026, 01:11 UTC

Pembacaan baca-saja melalui konektor Supabase untuk proyek VQE `vqemuyzveuirlkvdggjd` menghasilkan **283 entri** ledger, dengan versi tertinggi `20270730000000`. Source PR #623 berisi **334 file** migrasi pada snapshot yang diperiksa. Perbandingan berdasarkan versi dan nama menemukan **283 pasangan cocok**, **0 nama berbeda**, **51 versi source yang belum tercatat** (rentang `20270731000000`–`20270918000000`), dan **0 versi yang hanya ada di ledger VQE**. Versi terakhir yang belum tercatat adalah `20270918000000_communication_ticket_transition_replay`.

Angka 51 menggantikan hitungan 50 pada pembacaan 27 Desember sebelumnya karena migrasi replay transisi tiket komunikasi `20270918000000` kemudian ditambahkan ke source PR. Ini hanya rekonsiliasi versi/nama ledger: bukan pemeriksaan kesamaan DDL, data, privilege, RLS, atau urutan dan prasyarat setiap migrasi. Tidak ada migrasi, SQL, data, feature flag, atau Production yang diubah dalam pembacaan ini. Antrean tetap belum diterapkan ke VQE; perlu dry-run dan peninjauan prasyarat source sebelum migrasi staging apa pun, lalu UAT ulang pada build yang memakai skema tersebut.

Pemeriksaan advisor staging dan katalog policy/index yang lebih rinci pada 01:46 UTC dicatat dalam [tinjauan advisor VQE 27 Desember](VQE_STAGING_ADVISOR_REVIEW_2026-12-27.md). Tinjauan itu mengonfirmasi policy proyeksi ayat sudah memakai subkueri statement-level, indeks ganda pada `finance_expenses` masih ada sampai migrasi cleanup dalam antrean diterapkan, dan perlindungan sandi bocor tetap menjadi pengaturan Auth yang belum diubah.
