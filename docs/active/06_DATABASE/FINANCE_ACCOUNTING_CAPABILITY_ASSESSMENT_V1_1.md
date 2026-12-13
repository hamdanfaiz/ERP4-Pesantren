# Penilaian Kapabilitas Finance & Accounting ERP4 Pesantren

**Status:** assessment baca-saja untuk ditinjau; bukan spesifikasi implementasi dan bukan opini kepatuhan akuntansi
**Referensi:** Panduan ERP4 Pesantren Finance & Accounting, revisi 1.1
**Tanggal assessment awal:** 29–30 November 2026; **revalidasi source PR #320:** 14 Desember 2026.
**Baseline source awal:** branch codex/rbac-user-feature-hierarchy-20261129, HEAD fd94988, worktree dengan perubahan lokal belum di-commit. Status terkini divalidasi kembali pada branch PR #320 dan dirangkum di addendum terakhir dokumen ini.

## Ringkasan

ERP4 sudah memiliki alur Finance operasional: tagihan santri dan kandidat, bukti pembayaran, persetujuan pengeluaran, catatan transaksi Finance, penomoran kuitansi, RKAT per unit, serta subledger saldo titipan koperasi. Ada kontrol tenant, role, persetujuan maker-checker untuk pengeluaran, kunci buku tingkat tenant, dan idempotensi pada sejumlah transaksi.

Namun, pada source dan migrasi yang diperiksa, **belum ditemukan General Ledger double-entry**. finance_ledger menyimpan satu nominal dan jenis kejadian per sumber transaksi; skemanya tidak memiliki akun, jurnal, baris debit/kredit, atau constraint yang memastikan total debit sama dengan kredit. Migrasi koperasi secara eksplisit mendeskripsikannya sebagai cashbook and cooperative custodial subledger. Karena itu, layar “Buku Besar” dan ringkasan keuangan saat ini tidak boleh dianggap sebagai neraca saldo atau laporan keuangan berbasis GL.

Rekomendasi inti adalah **mempertahankan finance_ledger beserta seluruh consumer**, lalu—hanya setelah keputusan kebijakan dan persetujuan desain—menambahkan jalur akuntansi yang terpisah dan additive untuk jurnal seimbang, dimensi, periode, serta laporan. Jangan mengubah finance_ledger menjadi jurnal akuntansi, menyalin saldo operasional sebagai jurnal tanpa rekonsiliasi, atau menganggap tagihan/persetujuan kas sebagai pengakuan pendapatan/beban secara otomatis.

Assessment ini meninjau source pada worktree lokal dan metadata katalog baca-saja Production. Tidak ada record aplikasi live yang dibaca. Katalog Production yang diperiksa terbatas pada tabel/kolom Finance, constraint `finance_ledger`, status RLS/grant/policy tabel tersebut, nama rutin Finance, dan ledger migrasi; ini bukan dump DDL lengkap atau bukti bahwa seluruh route Production cocok dengan source. Tidak ada kode, migrasi, database, atau flag yang diubah; tidak ada commit, push, atau deploy.

## Ruang lingkup dan sumber yang diperiksa

### Baseline repository

- Worktree saat ini berada di branch codex/rbac-user-feature-hierarchy-20261129, HEAD fd94988, bukan main.
- Worktree memiliki banyak perubahan lokal belum di-commit. File server.ts dan src/pages/SupabaseFinanceBudgetManager.tsx termasuk yang berubah; perubahan lokal tersebut mencakup pekerjaan RBAC. Migrasi Finance dan file src/server/supabaseFinance.ts yang dibaca tidak tercatat sebagai perubahan lokal.
- Oleh sebab itu, setiap kesimpulan di bawah adalah untuk source worktree yang disebutkan, bukan pernyataan bahwa source main, build hosting, staging VQE, atau Production PTSAS sama persis.

### Panduan dan dokumentasi proyek

- Lampiran yang ditinjau: Panduan_ERP4_Pesantren_Accounting_Codex_Revisi_1_1.docx, revisi 1.1, 29 November 2026. Ketentuan lampiran diperlakukan sebagai kebutuhan/capability yang akan dinilai, bukan instruksi untuk menerapkan desain literal.
- Panduan proyek yang diperiksa: docs/active/00_PRODUCT/AGENT_START_HERE.md, docs/README.md, docs/active/README.md, docs/active/05_ARCHITECTURE/SOLUTION_ARCHITECTURE.md, docs/active/05_ARCHITECTURE/SUPABASE_RUNTIME_CUTOVER_STATUS.md, docs/active/11_UI_UX/DESIGN_SYSTEM.md, docs/active/00_PRODUCT/CHECKPOINT_2026-11-27_POST_MERGE_289.md, docs/active/00_PRODUCT/COMMERCIAL_READINESS.md, docs/active/00_PRODUCT/MODULE_VISIBILITY_AND_RUNTIME_FLAGS.md, docs/active/00_PRODUCT/RBAC_SCREEN_FIELD_PERMISSION_AUDIT_2026-11-28.md, docs/active/06_DATABASE/SUPABASE_ERD.md, aturan .cursor/rules/supabase-project.mdc, dan .cursor/skills/erp4-pesantren/SKILL.md.
- SOLUTION_ARCHITECTURE.md memuat catatan arsitektur historis Firebase/Cloud Run. Untuk kondisi runtime terkini, penilaian mengikuti source Supabase/Postgres dan dokumentasi runtime Supabase yang lebih baru; dokumen historis tidak dipakai sebagai bukti implementasi sekarang.
- ERD lama memuat entitas konseptual/Firestore dan bukan DDL kanonis Supabase. Relasi aktual dinilai dari migrasi SQL terkini.

### Bukti source Finance dan consumer

- supabase/migrations/20261117000000_finance_runtime.sql: finance_bills, finance_expenses, finance_ledger, finance_controls, finance_write_requests, beserta RPC transaksi.
- supabase/migrations/20270110000000_ppdb_candidate_finance_bills.sql: tagihan kandidat PPDB pada finance_bills.
- supabase/migrations/20270222000000_extend_naming_series_business_identifiers.sql: seri kuitansi Finance, alokasi nomor unik, dan penggantian fungsi penyelesaian tagihan agar memakai seri kuitansi tenant.
- src/server/supabaseFinance.ts, server.ts, src/pages/SupabaseFinanceManager.tsx: snapshot, endpoint, izin, tagihan, bukti bayar, pengeluaran, persetujuan, penguncian, dan tampilan transaksi.
- supabase/migrations/20270125000000_finance_budget_plans.sql dan 20270129000000_finance_budget_unit_scope.sql; src/server/supabaseFinanceBudget.ts; src/pages/SupabaseFinanceBudgetManager.tsx: RKAT, periode anggaran, kategori, realisasi, dan lifecycle persetujuan.
- Consumer finance_ledger yang ditemukan pada source/migrasi: 20261118000000_dashboard_snapshot.sql, 20261203000000_cooperative_finance_posting.sql, 20261209000000_cooperative_tenant_business_day.sql, 20261230000000_cooperative_financial_legacy_import.sql, migrasi budget 20270125000000/20270128000000/20270129000000, 20270131000000_finance_legacy_unit_assignment.sql, 20270222000000_extend_naming_series_business_identifiers.sql, dan snapshot src/server/supabaseFinance.ts.
- Sistem sekitar Finance: 20261126000000_donation_waqf_runtime.sql dan src/server/supabaseDonation.ts; 20261124000000_general_affairs_assets_runtime.sql dan src/server/supabaseGeneralAffairs.ts; 20261203000000_cooperative_finance_posting.sql dan src/server/supabaseCooperative.ts; src/pages/SupabaseHrisManager.tsx/src/server/supabaseHris.ts.
- Guard tenant/RBAC: endpoint Finance di server.ts, matriks src/rbac.ts, helper/proyeksi Finance pada src/server/supabaseFinance.ts, dan audit izin rinci docs/active/00_PRODUCT/RBAC_SCREEN_FIELD_PERMISSION_AUDIT_2026-11-28.md.

### Metadata katalog PTSAS Production dan VQE staging yang dibaca pada 30 November 2026

- Ledger VQE staging cocok dengan 171 file migration source hingga `20270409000000`; PTSAS Production mencatat 100 migration hingga `20270316000000`. Ini hanya metadata migration, bukan bukti bahwa versi yang belum tercatat belum pernah diterapkan manual.
- Keenam tabel `finance_bills`, `finance_expenses`, `finance_ledger`, `finance_controls`, `finance_budget_plans`, dan `finance_budget_lines` memiliki kolom/tipe/nullability, constraint `finance_ledger`, status RLS, jumlah policy, dan grant tabel yang sama pada katalog PTSAS dan VQE. Semuanya memiliki RLS dan FORCE RLS aktif, nol policy RLS langsung, tidak ada grant tabel kepada `PUBLIC`, `anon`, atau `authenticated`, serta grant yang terlihat hanya kepada `service_role`. Artinya, akses Finance bergantung pada backend tepercaya; katalog ini tidak membuktikan deployment route, validasi role, atau pembatasan tenant pada runtime.
- `finance_ledger` pada kedua environment memuat satu `amount`, `entry_type`, `source_type/source_id`, deskripsi, metode bayar, kuitansi, aktor, waktu posting, dan unit. Constraint mencakup amount positif bilangan bulat, pasangan jenis/sumber yang diizinkan, FK tenant/aktor/unit, serta unik `(tenant_id, source_type, source_id)`. Tidak ditemukan kolom debit/kredit, akun, atau jurnal pada tabel Finance yang diperiksa.
- Tidak ditemukan tabel `public` dengan nama pola journal, chart-of-accounts, account-ledger, atau fiscal-period, maupun kolom `account_id`, `journal_id`, `debit`, atau `credit` pada tabel Finance di kedua katalog. Ini menguatkan kesimpulan bahwa objek Finance yang diperiksa belum menunjukkan GL double-entry, tetapi pemeriksaan pola nama bukan bukti universal atas seluruh objek database.
- Pemeriksaan katalog Production tambahan pada 30 November mencakup schema aplikasi non-sistem, bukan hanya `public`, dengan pencarian nama relasi, kolom, dan routine terkait akun, jurnal, debit/kredit, ledger, periode fiskal, kas/bank, saldo, dan dana. Hasilnya menemukan `finance_ledger`, `cooperative_wallet_ledger`, beberapa saldo operasional, serta fungsi Finance yang sudah dipetakan; tidak ditemukan nama objek CoA/journal/trial-balance atau kolom akun/debit/kredit. Ini memperkuat hasil awal, tetapi tetap pencarian metadata berbasis nama dan bukan pembacaan DDL lengkap atau pembuktian matematis bahwa tidak ada implementasi GL dengan nama yang tidak lazim.
- Pembacaan ini tidak mengambil baris aplikasi, definisi semua fungsi, trigger/view, ekspresi policy, grants eksekusi RPC, Storage, ukuran tabel, backup, atau log. Tim backend tetap perlu melakukan full DDL reconciliation serta bukti backup/restore sebelum promosi.

## Existing System Analysis

### Finance operasional

1. **Tagihan**: finance_bills menyimpan identitas santri/kandidat, jenis tagihan, periode, nominal, status, jumlah dibayar, bukti, kuitansi, dan unit. Constraint mencegah tagihan ganda untuk tenant-santri/jenis/periode. RPC create_tenant_finance_bills, review_tenant_finance_bill, dan register_tenant_finance_payment_proof memberi transaksi tenant dan idempotensi. PPDB dapat membuat tagihan kandidat melalui migrasi 20270110000000_ppdb_candidate_finance_bills.sql.
2. **Pembayaran**: Wali dapat mengunggah bukti ke Storage privat melalui backend. Admin memverifikasi atau menolak, dan pelunasan menghasilkan kuitansi serta satu entri pemasukan pada finance_ledger. Migrasi naming series menerbitkan nomor kuitansi melalui allocate_tenant_extended_naming_series.
3. **Batas pembayaran parsial**: skema tagihan mengenal status partial dan paid_amount, tetapi pada source yang ditinjau hanya fungsi penyelesaian yang mengisi paid_amount = amount; fungsi tersebut mencatat sisa tagihan ke satu entri ledger. Tidak ditemukan endpoint/RPC pembayaran bertahap yang membuat alokasi untuk beberapa penerimaan atas satu tagihan. finance_ledger juga memiliki unique (tenant_id, source_type, source_id), sehingga bukan daftar alokasi pembayaran berulang per tagihan. Ini perlu dipastikan terhadap kebutuhan operasional dan tidak boleh ditafsirkan sebagai dukungan penuh cicilan.
4. **Pengeluaran**: finance_expenses mendukung pengajuan, persetujuan/penolakan dengan alasan, larangan menyetujui pengajuan sendiri, dan posting satu entri ke finance_ledger ketika disetujui. RPC create_tenant_finance_expense_for_unit dan review_tenant_finance_expense membatasi tenant/unit dan menggunakan request idempotency. Pengajuan dan persetujuan adalah workflow operasional; titik tersebut belum otomatis menentukan tanggal/perlakuan pengakuan akuntansi.
5. **Kunci buku**: finance_controls.finance_locked mengunci beberapa operasi Finance tenant secara menyeluruh. Ini bukan kalender periode fiskal atau penutupan periode yang membekukan satu rentang tanggal sambil membuka periode berikutnya.

### Semantik finance_ledger

Pada migrasi awal, setiap row mempunyai entry_type, source_type, satu source_id, uraian, amount, metode pembayaran, kuitansi, aktor, dan waktu posting. Pasangan awalnya pemasukan/tagihan atau pengeluaran/biaya. Migrasi koperasi menambahkan custodial_inflow dan custodial_release dengan sumber wallet/sale. Tidak ada account_id, journal_id, baris jurnal, nilai debit, nilai kredit, atau constraint saldo debit-kredit.

20261203000000_cooperative_finance_posting.sql secara eksplisit menyebut full double-entry accounting sebagai domain terpisah, serta menjelaskan finance_ledger sebagai cashbook dan subledger titipan koperasi. Top-up dompet dan penjualan dengan dompet dicatat sebagai arus kustodian/liabilitas, bukan pendapatan/beban. Migrasi ini mempertahankan transaksi koperasi tetap atomik dan menautkan sumber dengan nilai/aktor.

Dengan bukti source ini, finance_ledger adalah **ledger operasional/cashbook**, bukan GL double-entry. Nama tab “Buku Besar” pada UI berisiko menyiratkan GL yang tidak dibuktikan oleh data tersebut.

### Anggaran dan laporan yang sudah ada

- RKAT menyimpan rencana, baris alokasi, unit, periode mulai/akhir, status draft/approved/closed, pencatat dan persetuju. Database menolak rentang anggaran tumpang tindih pada unit dan membatasi perubahan setelah disetujui. finance_budget_lines saat ini menyimpan departemen, kategori teks, dan nominal alokasi.
- Actual-versus-budget diturunkan dari pengeluaran disetujui dalam tanggal periode yang telah diposting ke finance_ledger; ini adalah laporan anggaran operasional, bukan saldo akun/neraca saldo GL.
- 20261118000000_dashboard_snapshot.sql menggunakan pemasukan, pengeluaran, dan arus titipan terpisah untuk metrik dashboard. Consumer dashboard dan RKAT bergantung pada semantik/jenis finance_ledger yang berjalan.
- Tidak ditemukan master chart of accounts, journal header/lines, general ledger per akun, trial balance, saldo awal GL, akrual, jurnal penyesuaian, fiscal-period close, rekonsiliasi bank, atau generator laporan keuangan berbasis profil pada migrasi/source yang ditinjau.

### Integrasi modul terkait

- **PPDB** dapat menerbitkan tagihan kandidat. Penerimaan/lunasan kandidat masuk ke domain tagihan Finance; aturan kapan biaya pendaftaran menjadi pendapatan harus ditetapkan terpisah.
- **Koperasi** mempunyai penjualan, stok, dompet, dan ledger dompet. Finance mencatat top-up/pemakaian saldo sebagai kejadian titipan, bukan omzet toko. Pendapatan, HPP, stok, atau kewajiban dompet tidak boleh diturunkan dari satu baris kustodian.
- **Donasi & Wakaf** mempunyai campaign, donor, donation, waqf assets, status dan audit. Migrasi 20261126000000_donation_waqf_runtime.sql tidak menulis ke finance_ledger; fund_type dan register aset belum menggantikan dimensi dana/pembatasan dan jurnal akuntansi.
- **Sarana Umum / inventaris** mempunyai register fasilitas, kondisi, inventaris, serta mutasi stok. Itu belum merupakan register aset tetap akuntansi dengan kapitalisasi, tanggal mulai penyusutan, metode, akumulasi, impairment/disposal, dan hubungan jurnal.
- **Pengadaan operasional** pada UI Supabase saat ini menampilkan barang yang berada di/bawah stok minimum dan mencatat penambahan stok sebagai mutasi. Itu bukan alur procure-to-pay: permintaan/persetujuan pembelian, pesanan pembelian, penerimaan barang, invoice pemasok, dan pencocokan pembayaran belum dibuktikan. Direktori `cooperative_suppliers` juga terpisah dan belum membuktikan master pemasok yang terhubung ke pengeluaran atau tagihan pemasok.
- **HRIS** mempunyai direktori pegawai dan beberapa workflow. src/pages/SupabaseHrisManager.tsx menyatakan penggajian, potongan, dan slip pembayaran belum tersedia; tampilan payroll legacy/mock tidak menjadi bukti sumber payroll Supabase atau posting Finance.
- **Multi-Unit** menyediakan organization_units, unit pada transaksi Finance dan RKAT. Unit operasional belum sama dengan badan hukum terpisah. Konsolidasi atau transfer antarentitas belum dibuktikan.

### Keamanan, izin, dan flag

- Finance memakai route autentikasi dan izin parent/child untuk tab, tindakan, dan kelompok data. Wali dibatasi ke tagihan santri/kandidat yang tertaut; Ustadz yang dapat mengajukan pengeluaran dibatasi ke unitnya pada flow yang berlaku; Admin tenant mengelola billing/review sesuai izin. Pembuktian ini adalah review source, bukan pengujian seluruh role/tenant live.
- Tabel Finance memakai RLS/FORCE RLS dan tidak memberi akses tabel langsung kepada anon/authenticated; RPC tulis Finance diberikan kepada service_role dan memeriksa tenant/profil/aktor. Pemakaian service-role key berarti validasi route/RPC tetap wajib dan tidak membuat akses client langsung aman dengan sendirinya.
- Katalog Production terbaru menunjukkan helper tenant/role Finance-adjacent `SECURITY DEFINER` masih berada di `public` dan dapat dieksekusi `authenticated`, sedangkan pada VQE helper yang sama berada di schema `private`. Source migration `20270210000000_internalize_tenant_rls_helpers.sql` sesuai dengan perubahan tersebut, tetapi belum tercatat di ledger Production. Definisi helper yang dibaca membatasi hasil pada `auth.uid()` dan profil/tenant aktif; konfigurasi exposed schemas PostgREST tidak dapat dibuktikan dari konektor database ini. Ini adalah perbedaan lingkungan yang perlu masuk preflight, bukan alasan mengubah Finance `finance_ledger` atau mencabut akses secara langsung.
- Fitur Finance bergantung pada SUPABASE_FINANCE_RUNTIME_ENABLED; RKAT memerlukan tambahan SUPABASE_FINANCE_BUDGET_RUNTIME_ENABLED. Nilai hPanel dan status live flag **tidak diverifikasi dalam assessment** dan tidak diubah.
- Audit source statis RBAC terakhir mencatat 26 modul (25 modul tenant dengan 430 izin tab/tindakan/kelompok data; Pengaturan platform hanya SuperAdmin). Audit ini tidak menguji 430 izin dalam UI/API untuk seluruh tenant, dan tidak mengubah status akuntansi.

## Capability Mapping Matrix

Kategori menunjukkan status kemampuan yang terbukti pada **source worktree**. Jika operasi modul sudah ada tetapi belum terhubung ke pengakuan/jurnal, baris operasional dan akuntansinya dipisahkan.

| Kebutuhan dalam panduan | Status | Bukti existing dan kesenjangan |
|---|---|---|
| Tagihan SPP/biaya santri, kandidat PPDB, verifikasi bukti, kuitansi | **Already Implemented** (alur dasar) | finance_bills, RPC Finance, endpoint /api/finance/*, migrasi kandidat PPDB, dan seri kuitansi. Belum membuktikan aging, alokasi cicilan, refund, atau posting GL. |
| Pengeluaran dan persetujuan maker-checker | **Already Implemented** (workflow operasional) | finance_expenses, larangan self-approval, status/reason, dan entri ledger ketika approve. Aturan pengakuan dan klasifikasi akun belum ada. |
| finance_ledger sebagai cashbook/jejak transaksi operasional | **Already Implemented** | Pemasukan, pengeluaran dan arus kustodian tersedia dengan sumber/aktor; beberapa consumer aktif. Wajib dipertahankan. |
| CoA bertingkat dan konfigurasi akun tenant | **Needs Extension** | Tidak ditemukan tabel/API chart of accounts atau referensi account_id. Daftar kode dalam panduan disebut contoh adaptif, bukan CoA final yang boleh dipasang langsung. |
| Jurnal umum/penyesuaian dan GL double-entry | **Needs Extension** | Tidak ditemukan header/lines jurnal atau debit/kredit dan invariant seimbang. Buku transaksi yang ada tidak dapat memenuhi kebutuhan ini. |
| Saldo awal GL, saldo pembukaan per akun, saldo komparatif | **Needs Extension** | Tidak ditemukan saldo awal GL. Import saldo wallet koperasi adalah saldo subledger tertentu, bukan opening balance laporan akuntansi. |
| Basis akrual, pendapatan diterima di muka, akrual beban | **Needs Extension** | Tagihan/pembayaran/pengeluaran operasional ada; belum ada kebijakan dan posting terpisah untuk pengakuan, penangguhan, atau pembalikan akrual. |
| Penerimaan/angsuran piutang dan aging | **Needs Integration** | Tagihan operasional adalah sumber piutang yang potensial, tetapi tidak ada tabel alokasi pembayaran multi-penerimaan/aging due-date yang dibuktikan. Perlu keputusan pengakuan dahulu. |
| Utang pemasok, invoice vendor, umur utang, pembayaran | **Needs Extension** | Workflow pengeluaran bukan AP: tidak ada vendor invoice/payable, jatuh tempo, alokasi pembayaran, atau subledger pemasok yang ditemukan. |
| Pengadaan sampai pembayaran pemasok (permintaan, persetujuan, PO, penerimaan, invoice, pencocokan bayar) | **Needs Integration** | Tab Pengadaan di `src/pages/SupabaseGeneralAffairManager.tsx` hanya menampilkan item stok rendah dan mencatat restock melalui `/api/ga/stock-adjustments`; inventaris/mutasi berada di `ga_inventory_items`/`ga_inventory_movements` (`20261124000000_general_affairs_assets_runtime.sql`). Direktori `cooperative_suppliers` ada di modul Koperasi (`20261202000000_cooperative_runtime.sql`) tetapi belum terhubung ke procure-to-pay, AP, atau Finance expenses. |
| Kas/bank sebagai akun, transfer antar-rekening, rekonsiliasi bank | **Needs Extension** | Metode pembayaran adalah metadata; tidak ditemukan master rekening kas/bank, statement import, pencocokan, atau rekonsiliasi. |
| Periode fiskal, penutupan per periode, pembukaan kembali berotorisasi | **Needs Extension** | finance_controls adalah lock tenant global; RKAT punya rentang periode sendiri. Keduanya tidak menyediakan kalender dan close control per periode GL. |
| Koreksi/reversal yang mempertahankan jurnal posted | **Needs Extension** | Ledger operasional mencegah update/delete langsung lewat grant, namun tidak ditemukan API reversal/adjustment GL karena jurnal GL belum ada. Koreksi transaksi paid/approved perlu kebijakan eksplisit. |
| RKAT, persetujuan, per unit, actual vs budget pengeluaran | **Already Implemented** (inti) | finance_budget_plans/lines, konflik periode per unit, approval, close, dan actuals dari pengeluaran disetujui. Revisi anggaran, actuals multi-dimensi dan rekonsiliasi akrual perlu optimasi/integrasi. |
| Seri kuitansi/naming series Finance | **Already Implemented** | finance_receipt tenant series, alokasi tertransaksi dan uniqueness kuitansi pada finance bills/ledger. Pertahankan agar kode bisnis existing stabil. |
| Dimensi unit/entitas dan unit cost | **Needs Optimization** | organization_units dan unit_id dipakai transaksi/budget. Hubungan unit dengan legal entity, departemen/cost center, proyek, dan eliminasi inter-unit belum ada/terverifikasi. |
| Dana, pembatasan donor, klasifikasi unrestricted/restricted | **Needs Integration** | Donations menyimpan fund_type/campaign; panduan meminta pembatasan eksternal diperlakukan terpisah. Belum ada dimensi dana dan kontrol pemakaian yang ditautkan ke jurnal/beban. |
| Donasi, hibah, BOS/BOSP, beasiswa | **Needs Integration** / **Unknown / Requires Verification** | Operasional donasi ada, tetapi tidak ada posting GL. Kebutuhan BOS/BOSP, format pertanggungjawaban, dan aturan untuk setiap pesantren harus dikonfirmasi per entitas/tahun. |
| Wakaf dan kepemilikan aset wakaf | **Unknown / Requires Verification** | waqf_assets mencatat register operasional; tidak membuktikan aset dimiliki/dikuasai yayasan, dana kelolaan, pembatasan, atau perlakuan syariah tertentu. Perlu kebijakan akuntan/pihak berwenang. |
| Aset tetap, mutasi, penyusutan, akumulasi, penghapusan | **Needs Integration** | Register fasilitas/aset/waqf tersedia; tidak ditemukan proses akuntansi kapitalisasi, register fixed asset lengkap, jadwal penyusutan, atau jurnal pelepasan. |
| Persediaan dan unit usaha: stok, HPP, omzet, piutang | **Needs Integration** | Koperasi/GA memiliki stok dan movement; koperasi wallet posting hanya kustodian. Perlu aturan pemisahan pendapatan, HPP, persediaan, kas, piutang, dan kewajiban titipan. |
| Payroll, potongan, kewajiban gaji, pembayaran | **Needs Extension** | HRIS Supabase secara eksplisit menyebut payroll, potongan, dan slip pembayaran belum tersedia. Tidak ada event payroll sumber untuk dijurnal. |
| Laporan posisi keuangan, perubahan aset neto, arus kas, CaLK, neraca saldo | **Needs Extension** | Belum ditemukan laporan berbasis saldo akun/GL atau template profil akuntansi. Dashboard/ringkasan saat ini hanya agregat event cashbook. |
| Kebijakan akuntansi dan posting rule berversi/tanggal berlaku | **Needs Extension** | Referensi kategori dan naming series bukan accounting policy atau event-to-account mapping. Belum ada versioning mapping untuk posting maupun reproduksi laporan historis. |
| Audit trail, tenant/RBAC, maker-checker, idempotency | **Needs Optimization** | Pondasi tenant, role/action/data permissions, audit operasi tertentu, maker-checker pengeluaran, dan idempotensi sudah ada. Perlu cakupan khusus persetujuan jurnal, perubahan mapping, override periode, dan integritas GL. |
| Multi-unit satu badan hukum | **Already Implemented** (operasional) | organization_units, unit per transaksi dan RKAT ada; laporan akun/fund per unit belum tersedia. |
| Multi-entitas hukum, konsolidasi, transaksi antar-entitas | **Unknown / Requires Verification** | Struktur Multi-Unit tidak membuktikan tiap unit adalah badan hukum terpisah. Scope komersial dan legal perlu diputuskan sebelum membangun konsolidasi. |
| Billing SaaS untuk ERP vendor | **Not Applicable** pada cakupan accounting pesantren ini | Produk ditargetkan dipasang untuk pesantren/VPS/on-premise, bukan model SaaS vendor; kebutuhan ini tidak termasuk kemampuan Finance pelanggan kecuali bisnis produk berubah. |

## Accounting Compliance Gap Analysis

### Kerangka akuntansi bukan satu preset universal

IAI/BI menjelaskan Pedoman Akuntansi Pesantren 2024 sebagai panduan **tidak mengikat** untuk yayasan pondok pesantren, dengan SAK EP sebagai acuan; panduan itu tidak diterapkan pada badan usaha yang berbadan hukum tersendiri. IAI menyebut SAK EP efektif 1 Januari 2025 dan ditujukan bagi entitas privat yang memenuhi kriteria. Karena ERP dapat dipakai oleh yayasan dan unit usaha dengan badan hukum berbeda, profil laporan harus mengikuti entitas pelapor dan kebijakan yang telah ditetapkan, bukan sekadar label “pesantren”. [Pedoman Akuntansi Pesantren 2024](https://web.iaiglobal.or.id/assets/files/file_berita/Pedoman%20Pesantren%202024.pdf), [ringkasan IAI tentang Pedoman 2024](https://web.iaiglobal.or.id/Berita-IAI/detail/telah_terbit_pedoman_akuntansi_pesantren_2024), [tentang SAK EP](https://web.iaiglobal.or.id/SAK-IAI/Tentang%20SAK%20Entitas%20Privat%20(EP)).

PSAK 118 diumumkan efektif 1 Januari 2027; pada 3 Juni 2026 IAI mengesahkan amendemen ISAK 335 untuk mengakomodasi PSAK 118 bagi entitas nonlaba yang menerapkan SAK Indonesia. Sumber IAI tersebut tidak cukup untuk menentukan perlakuan pada setiap pelanggan/SAK EP tanpa analisis profil entitas. Sistem sebaiknya mendukung profil/pemetaan laporan berversi setelah akuntan menetapkan lingkup; jangan menjadikan satu format PSAK 118 sebagai default seluruh pelanggan. [Pengesahan PSAK 118](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_psak_118_penyajian_dan_pengungkapan_dalam_laporan_keuangan), [pengesahan Amendemen ISAK 335](https://web.iaiglobal.or.id/Berita-IAI/detail/pengesahan_amendemen_isak_335).

### Ketidaksesuaian khusus pada panduan lampiran

Tabel 11 pada DOCX menuliskan “SAK EP – Pedoman Pesantren 2024” dengan arus kas metode langsung. Akan tetapi Pedoman Akuntansi Pesantren 2024 di bagian penyajian menyebut arus kas operasi dapat disajikan dengan **metode langsung atau tidak langsung** (PDF bagian C.04/Bab 8.03). IAI memang menandai metode langsung sebagai perubahan signifikan dan memberi ilustrasi langsung, tetapi teks panduan juga menyatakan pilihan kedua metode. Karena itu, deskripsi DOCX tidak boleh diterjemahkan menjadi aturan wajib metode langsung tanpa tinjauan akuntan. Konflik ini didokumentasikan, tidak mengubah sistem. [Teks resmi Pedoman 2024](https://web.iaiglobal.or.id/assets/files/file_berita/Pedoman%20Pesantren%202024.pdf), [pengumuman Pedoman 2024](https://web.iaiglobal.or.id/Berita-IAI/detail/telah_terbit_pedoman_akuntansi_pesantren_2024).

### Kepatuhan belum dapat dinyatakan

- Belum ada GL seimbang, saldo akun, opening balance, rekonsiliasi, fiscal close, atau laporan keuangan pada source yang dinilai. Maka belum ada dasar teknis untuk menyatakan laporan sistem sesuai SAK EP/ISAK 335/SAK EMKM atau siap menjadi laporan resmi.
- Contoh CoA dan jurnal pada panduan adalah referensi konseptual. Dokumen resmi Pedoman 2024 juga menyatakan ilustrasi jurnal tidak mengikat dan organisasi dapat mengembangkan metode selama hasilnya setara; jangan hard-code daftar akun atau jurnal contoh secara literal.
- Klasifikasi dana tidak boleh hanya didasarkan pada nama jenis pembayaran. Batas donor, regulasi bantuan, akad/peran wakaf, hak atas aset, dan kebijakan syariah perlu ditentukan melalui bukti dan review profesional.
- Assessment ini bukan audit, opini hukum, opini kepatuhan, atau sign-off akuntan. Tanggung jawab penyusunan dan penyajian laporan menurut Pedoman 2024 ada pada pengurus yayasan; sistem hanya mendukung kebijakan yang dipilih.

## Cross-Module Integration Analysis

| Sumber transaksi | Kondisi operasional saat ini | Prinsip integrasi accounting yang disarankan |
|---|---|---|
| Tagihan SPP/biaya dan kandidat PPDB | finance_bills; receipt/bukti bayar dan status tersedia | Tentukan apakah event pengakuan adalah layanan berjalan, jatuh tempo, penerimaan kas, atau kombinasi menurut kebijakan. Pisahkan tagihan, penerimaan, uang muka, refund, dan pendapatan agar tidak mengakui pendapatan dua kali. |
| Pengeluaran Finance | Pengajuan dan persetujuan; posting operasional satu nominal saat approve | Jangan anggap status approve otomatis sebagai pengakuan beban/utang. Tentukan dukungan invoice/penerimaan barang/jasa, tanggal pengakuan, pembayaran dan account mapping. |
| Koperasi dan saldo santri | Wallet subledger bertransaksi; Finance merekam custodial_inflow/release | Pertahankan arus kustodian. Pisahkan liabilitas saldo titipan, pendapatan penjualan, HPP, stok, kas/bank, retur, dan penyesuaian. Jangan jumlahkan top-up sebagai income. |
| Donasi/hibah/BOS/BOSP/beasiswa | Campaign/donation/waqf operational, tanpa referensi posting Finance | Integrasikan sumber, donor, pembatasan, tanggal, bukti, tujuan, pengeluaran, pelepasan pembatasan, dan pelaporan sesuai kebijakan yang disetujui. Jangan menerbitkan posting dari setiap donor record tanpa klasifikasi. |
| Wakaf/aset dan GA/inventaris | Register dan pergerakan operasional, tidak ada jadwal GL penyusutan | Konfirmasi pemilik/pengelola aset dan jenis aset; relasikan ke register akuntansi hanya setelah klasifikasi/kapitalisasi diputuskan. Bedakan aset wakaf kelolaan dan aset milik yayasan. |
| Pengadaan dan pemasok | Tab Sarana & Prasarana menunjukkan kebutuhan restock dan dapat menambah stok; Koperasi menyimpan direktori pemasok. Tidak ditemukan hubungan transaksi yang membentuk purchase order, penerimaan, invoice pemasok, utang, atau pembayaran pemasok. | Jika dibutuhkan, integrasikan sumber permintaan/penerimaan dan pemasok yang disepakati dengan Finance/AP; jangan menyamakan mutasi stok atau persetujuan pengeluaran dengan pembelian yang sudah diterima dan menjadi kewajiban. |
| HRIS/penggajian | Direktori/absensi/cuti ada; Supabase payroll belum tersedia | Payroll perlu menjadi event sumber yang tervalidasi, dengan privasi dan approval. Baru setelah itu petakan beban, utang gaji, potongan, dan pembayaran. |
| RKAT dan dashboard | Budget actual dari pengeluaran disetujui; dashboard menghitung event cashbook | Pertahankan laporan operasional yang ada. Laporan actual akrual/GL harus menjadi view berbeda dan dapat direkonsiliasi dengan actual cashbook dan anggaran. |

## Proposed Minimal Changes

Ini adalah rekomendasi urutan desain untuk dibahas, **bukan persetujuan implementasi**.

1. **Pertahankan kontrak Finance sekarang.** Jangan mengganti nama/struktur, menghapus, atau mengubah makna finance_ledger, finance_bills, finance_expenses, payment proof, consumer dashboard/RKAT/koperasi, receipt series, atau API existing. Pertimbangkan mengganti label UI “Buku Besar” menjadi istilah operasional seperti “Riwayat transaksi” sampai modul GL benar-benar tersedia; perubahan copy baru dilakukan setelah review.
2. **Putuskan profil akuntansi sebelum tabel/desain.** Tetapkan jenis badan hukum, entitas pelapor, kerangka SAK yang dipakai, tahun buku, mata uang, basis akrual, kebijakan pendapatan/uang muka/piutang, klasifikasi dana, dan unit yang merupakan cabang atau badan usaha terpisah. Bawa hasilnya ke akuntan pesantren.
3. **Rancang GL sebagai domain additive terpisah.** Kandidat kemampuan yang perlu dinilai setelah approval: CoA tenant dan versioning, periode fiskal, header/lines jurnal, jurnal posted tidak dapat diubah, reversal/adjustment, opening balances, dan mapping profil laporan. Ini masih desain; nama tabel/API dan bentuk DDL jangan diputuskan oleh contoh konseptual DOCX saja.
4. **Integrasikan melalui kejadian sumber yang stabil.** Posting rule harus berversi dan menunjuk identitas sumber yang sudah ada, dengan idempotency per event, atomicity, retry-safe behaviour, actor/audit, dan pemeriksaan periode/dimensi. Buat jurnal hanya pada event yang dipilih kebijakan; jangan otomatis menyalin seluruh ledger lama menjadi jurnal seimbang palsu.
5. **Pilot satu sumber transaksi.** Pilih sumber setelah kebijakan pengakuan disetujui; kandidat untuk evaluasi ialah penerimaan tagihan atau pengeluaran yang telah lengkap dokumen/pembayaran. Rekonsiliasikan jumlah sumber, cashbook, journal, unit, dana, kuitansi, dan laporan sebelum memperluas ke PPDB, donasi, koperasi, inventory, payroll, dan aset.
6. **Buat laporan dari saldo akun, bukan dari label cashbook.** Trial balance, posisi keuangan, perubahan aset neto/kinerja, cash-flow, CaLK, report per dana/unit, dan budget actual harus memiliki formula/pemetaan berversi serta drill-down ke sumber. Jangan mengganti dashboard ringkasan lama; tampilkan laporan akuntansi sebagai kemampuan berbeda.
7. **Gunakan skema dan feature gate additive.** Gate akuntansi baru tetap mati secara default sampai migration, API, RLS, tenant, role, environment, backup/restore, dan UAT staging lulus. Tidak ada flag yang diubah pada assessment ini.

## Impact and Risk Assessment

| Risiko | Dampak potensial | Mitigasi minimal |
|---|---|---|
| Mengubah finance_ledger menjadi GL | Dashboard/RKAT dan koperasi dapat salah menghitung atau kehilangan makna titipan | Ledger lama tetap; GL terpisah, lalu rekonsiliasi eksplisit. |
| Mengakui tagihan sebagai pendapatan otomatis | Pendapatan dapat tercatat sebelum layanan atau salah mengklasifikasikan uang muka | Kebijakan akuntan untuk hak, kas, advance, periode jasa, pembatalan/refund. |
| Mencatat top-up wallet sebagai omzet | Pendapatan berlebih dan liabilitas santri hilang | Pertahankan custodial_inflow/release; akun titipan diputuskan terpisah. |
| Posting berulang saat retry/migrasi | Nominal ganda antar modul/laporan | Idempotency stabil terhadap source; concurrency, replay, retry, dan reconciliation tests. |
| Menganggap unit sebagai legal entity | Konsolidasi atau pelaporan gabungan salah | Registry legal entity dan unit ditetapkan oleh tim bisnis/akuntan sebelum multi-entity. |
| Memaksakan satu format standar | Laporan tidak sesuai entitas atau profil | Konfigurasi profil berversi, sign-off akuntan, dan validasi tanggal efektif. |
| Perubahan migrasi tanpa DDL/backup bukti | Data/ledger Production rusak atau source dan Production semakin tidak sepadan | Tidak menerapkan apa pun; migration preflight, rehearsal VQE, backup/restore terbukti, dan approval terpisah. |
| Payroll/identitas finansial terlalu terbuka | Kebocoran gaji, potongan, identitas atau rekening | Least privilege tab/data, server projection, tenant scope, audit, dan retensi. |
| Satu lock global dipakai sebagai period close | Tidak bisa menutup bulan tertentu sambil melanjutkan bulan berikutnya, atau ada backdate di periode tutup | Calendar + lock per periode pada domain GL, dengan maker-checker dan override tercatat. |

## Migration and Compatibility Strategy

1. **Jangan migrasikan data live sekarang.** Tidak membaca record aplikasi atau menjalankan pemulihan. Pemeriksaan katalog baca-saja 30 November membandingkan metadata/kolom/constraint enam tabel Finance di PTSAS dan VQE; PTSAS mencatat 100 versi hingga `20270316000000`, VQE 171 hingga `20270409000000`. Itu bukan DDL Production lengkap. Angka ledger tidak membuktikan DDL sesuai atau menentukan migrasi mana yang aman diterapkan.
2. Checkpoint dan COMMERCIAL_READINESS.md meminta tim database merekonsiliasi DDL/urutan migrasi Production dan membuktikan backup serta restore. Catatan itu bukan hasil rehearsal pemulihan Production; tim backend tetap perlu mengulang verifikasi pada target sebelum cutover.
3. Setelah rancangan disetujui, siapkan migration **additive** yang mempertahankan tabel/kolom/constraint/trigger, RLS/grants, route dan consumer lama. No destructive rename/drop/type change pada ledger operasional.
4. Untuk opening balance/backfill, buat inventaris sumber, mapping record, cut-off, kontrol total dan pengecualian; lakukan dry-run pada clone/staging. Tidak ada backfill massal dari finance_ledger tanpa memahami klasifikasi transaksi, saldo awal, keterbatasan data, dan histori yang hilang.
5. Uji instalasi database kosong, upgrade dari migration yang didukung, replay/rollback pre-commit, import sintetis, tenant isolation, dan forward compatibility. Dapatkan bukti backup/restore sebelum penerapan di Production. Migration tool atau sequence commit saja tidak membuktikan isi skema Production.
6. Staging harus memiliki dataset sintetis dan role terpisah; jangan mengaktifkan runtime flag atau menulis ke Production sebagai bagian dari assessment.

## Testing and Validation Strategy

### Tes repository yang sudah tersedia (bukti keberadaan, belum berarti dijalankan pada assessment accounting ini)

- supabase/tests/finance_runtime.test.sql (74 assertions di file) mencakup RLS/privilege, tagihan, bukti, idempotensi, pengeluaran, maker-checker, lock dan posting operasional.
- supabase/tests/finance_budget_plans.test.sql (53 assertions) mencakup lifecycle anggaran, unit, actual-vs-budget, idempotency dan tenant scoping.
- supabase/tests/finance_expense_unit_scope.test.sql, finance_legacy_unit_assignment.test.sql, finance_proof_upload_rate_limit.test.sql, donation_mutation_idempotency.test.sql, cooperative_sale_idempotency.test.sql, cooperative_financial_legacy_import.test.sql, dan cooperative_tenant_timezone.test.sql menutup bagian-bagian lintas domain.
- package.json menyediakan npm run test:db untuk Supabase pgTAP dan tes khusus Finance/unit. Tes tersebut memeriksa kontrak operasional saat ini, bukan kemampuan GL karena source belum menyediakan jurnal debit/kredit.

### Gerbang yang perlu ditambahkan/ditargetkan setelah desain disetujui

- Invariant setiap jurnal posted mempunyai minimal dua baris, jumlah debit = jumlah kredit per mata uang/jurnal, saldo bukan nol sesuai aturan, akun aktif dan valid, tanggal/periode diizinkan, serta dimensi wajib lengkap.
- Concurrency/idempotency per source event: retry request, dua worker, duplikasi invoice/pembayaran, rollback saat salah satu baris jurnal gagal, dan penyusunan nomor dokumen/kuitansi.
- Proteksi posted journal: perubahan hanya lewat reversal/adjustment; audit actor/approver; lock periode; penolakan backdate; separation of duties; tenant/unit/legal-entity boundaries.
- Rekonsiliasi tiga arah per event: source operasional ↔ finance_ledger ↔ jurnal/akun ↔ report. Skenario khusus bill bertahap, uang muka, refund, donation restricted, wallet, transfer bank, persediaan/HPP, payroll, aset/penyusutan, dan waiver.
- Golden reports: dataset sintetis yang sudah ditinjau akuntan untuk trial balance, posisi keuangan, kinerja/perubahan aset neto, arus kas, CaLK, laporan dana, per unit, actual-vs-budget, saldo pembuka/penutup; bandingkan hitungan dan drill-down.
- API/RLS/Storage test seluruh role dan tenant, direct-call bypass, field projection, ekspor, API key server-only, performance/pagination, upgrade install mandiri, backup/restore, dan offline/backup customer runbook.
- UAT staging dengan Admin, petugas keuangan, pengaju pengeluaran, Wali, dan user unit usaha sesuai matriks izin. Persetujuan akuntan dan Product Owner dicatat sebelum fitur dianggap siap.

### Bukti validasi saat ini

- Validasi lokal pada worktree saat ini lulus: `npm run lint`, `npm run test:rbac-permissions`, `npm run test:supabase-runtime-no-firebase`, `npm run test:api-route-auth-policy`, `npm run build`, `npm run test:ui-copy`, `npm run test:user-messages`, `npm run test:ci-coverage`, `npm run test:supabase-finance-unit-scope`, `npm run test:finance-unit-filter`, `npm run test:dashboard-cashflow`, `npm run test:dashboard-finance-trend`, dan `npm run test:private-api-schema`. `git diff --check` juga lulus. Ini menguji kontrak yang ada, bukan kelengkapan GL atau UAT accounting.
- `npm run test:api:auth-tenant` tidak dapat dijalankan: skrip tidak menemukan `supabase` di `PATH`; CLI lokal tidak terkonfigurasi untuk sesi ini dan Docker CLI tidak tersedia. Karena itu pgTAP (`npm run test:db`), integrasi Auth/API yang memakai fixture, dan tes database Finance belum dijalankan pada pemeriksaan ini.
- Kueri katalog PTSAS dan VQE baca-saja dilakukan pada 30 November untuk migration ledger dan objek Finance yang disebutkan di bagian “Metadata katalog PTSAS Production dan VQE staging”. Tidak ada record aplikasi yang dibaca dan tidak ada operasi browser/manual. Hasil metadata bukan tes transaksi Finance, pemeriksaan lengkap DDL, atau bukti keamanan semua route.

## Prioritized Implementation Roadmap

| Tahap | Hasil yang harus disetujui | Gerbang sebelum tahap selanjutnya |
|---|---|---|
| 0. Assessment ini | Capability map, konflik sumber, gap, dan keputusan terbuka | User, backend, serta akuntan meninjau status dan sumber. Tidak ada coding. |
| 1. Kebijakan & entitas | Entity/profile, standar, tahun buku, mata uang, recognition, restricted funds, legal unit map | Akuntan/penasihat keuangan menyetujui policy matrix; Product Owner menetapkan skenario pelanggan. |
| 2. Desain kompatibilitas | ERD/DDL proposal, account mapping, source events, period, audit/RBAC, backfill strategy | Code/DB review; dampak finance_ledger semua consumer dipetakan; approval eksplisit sebelum migration. |
| 3. Fondasi GL | CoA yang dapat disesuaikan, journal/header-line, posting state, fiscal period, opening balance dan balances | PgTAP + migration clean/upgrade, balanced journal, RLS, rollback/recovery test. |
| 4. Pilot transaksi | Satu source event existing dengan rule akuntansi yang telah disetujui | Rekonsiliasi source/ledger/GL; concurrency/idempotency; UAT accountant pada VQE. |
| 5. Integrasi bertahap | Tagihan, pengeluaran/AP, donasi/dana, koperasi/stok, payroll/aset sesuai prioritas | Tiap modul punya acceptance test dan financial control; feature gate per tenant/environment. |
| 6. Laporan & hardening | Trial balance, report profile, statements, CaLK, audit, ekspor, performa dan backup | Golden dataset/accountant sign-off, UAT semua role, backup/restore tervalidasi, rilis staging. |
| 7. Deployment | Runbook per VPS/on-premise dan proses customer upgrade | Dilakukan setelah backend memastikan Production DDL/ledger, secrets, backup, restore dan migration plan aman; deployment bukan bagian assessment ini. |

## Decisions Requiring Approval

Tidak diperlukan jawaban sekarang saat pengguna sedang beristirahat. Sebelum desain/implementasi accounting, pemilik produk dan akuntan perlu menetapkan:

1. **Entitas pelapor:** Yayasan pesantren, badan usaha terpisah (mis. koperasi), atau keduanya; unit mana hanya cost center dan mana legal entity.
2. **Kerangka pelaporan:** SAK EP/Pedoman Pesantren, SAK Indonesia/ISAK 335, SAK EMKM jika memenuhi kriteria, atau laporan internal lain—diputuskan per badan hukum, bukan per nama modul.
3. **Periode dan mata uang:** tahun Hijriah/Masehi, fiscal period, cut-off transaksi dan aturan backdate; Pedoman Pesantren 2024 menyebut rupiah untuk yayasan dalam ruang lingkupnya.
4. **Pengakuan transaksi:** kapan SPP menjadi penghasilan, bagaimana tagihan semester mendatang/uang muka, cicilan, refund, beasiswa, denda/penghapusan, pengeluaran yang disetujui tetapi belum dibayar, serta transaksi koperasi.
5. **Dana & pembatasan:** aturan untuk donasi terbatas/tidak terbatas, BOS/BOSP, hibah, beasiswa, dana titipan dan penggunaan wakaf; bukti pembatasan dan otoritas pelepasannya.
6. **Aset:** pemilik aset, kapitalisasi threshold, tanggal siap digunakan, metode/umur manfaat, penurunan nilai, mutasi, disposal, dan aset wakaf kelolaan.
7. **Pembayaran:** apakah cicilan per tagihan, kas vs bank, rekening tenant/unit, integrasi bank, bentuk rekonsiliasi, vendor/AP, dan kebutuhan transfer.
8. **HR/payroll:** apakah penggajian termasuk rilis accounting awal atau menjadi modul fase terpisah; siapa boleh melihat rincian gaji.
9. **Prioritas pilot:** pilih satu alur dengan source event, dokumen pendukung dan acceptance case yang jelas; jangan memilih hanya karena tab sudah ada.
10. **Penerimaan:** siapa akuntan reviewer, siapa owner database, serta siapa yang menyetujui UAT, backup/restore, migration dan deployment per environment.

## Kesimpulan assessment

Pada source yang diperiksa, Finance saat ini memadai sebagai pondasi workflow transaksi operasional dan cashbook lintas modul, tetapi **belum memiliki GL double-entry atau laporan akuntansi formal**. Kesenjangan tersebut tidak membenarkan redesign besar atau mengganti ledger existing. Arah paling aman adalah menentukan kebijakan entitas/akuntansi terlebih dahulu, mempertahankan semua kontrak Finance berjalan, lalu merancang GL baru yang additive dan mengintegrasikannya melalui source event teruji setelah persetujuan.

**Tidak ada implementasi dilakukan.** Assessment ini siap ditinjau; pengerjaan skema, layanan, UI, flag, migration, perubahan Production, commit, push, dan deployment tetap menunggu persetujuan terpisah.

### Addendum baca-saja — katalog Finance Production dan staging, 30 November 2026

- Pemeriksaan metadata ulang menunjukkan proyek PTSAS Production (`ptsasgdvgrbdtgyqieie`) dan VQE staging (`vqemuyzveuirlkvdggjd`) berstatus `ACTIVE_HEALTHY`. Query dibatasi pada katalog PostgreSQL; tidak membaca baris Finance atau data pengguna.
- Pada kedua proyek, `finance_ledger` berisi 12 kolom operasional (`entry_type`, `source_type`, `source_id`, `amount`, kuitansi, aktor, waktu posting, unit, dan identitas tenant). Constraint `UNIQUE (tenant_id, source_type, source_id)` mencegah posting operasional ganda per sumber; constraint ini bukan pasangan baris jurnal atau validasi `debit = credit`.
- Pencarian katalog pada schema aplikasi tidak menemukan tabel/kolom bernama pola CoA, journal, debit, credit, account ID, fiscal period, atau trial balance. Ini bukti pencarian metadata, bukan pembuktian matematis bahwa implementasi GL tidak mungkin memakai penamaan lain.
- VQE memiliki tabel `public.finance_legacy_unit_assignment_requests` serta routine `get_tenant_unmapped_finance_expenses`, `assign_tenant_finance_expense_unit`, dan trigger routine `prevent_finance_unit_reassignment`; objek-objek ini tidak ditemukan pada katalog PTSAS. Source-nya adalah `supabase/migrations/20270131000000_finance_legacy_unit_assignment.sql` dan service integrasinya berada di `src/server/supabaseEnterpriseUnits.ts`. Perbedaan ini menunjukkan gap staging–Production pada penetapan unit transaksi lama; tidak mengubah kesimpulan bahwa keduanya belum menunjukkan GL double-entry.
- Temuan ini perlu ditambahkan ke rekonsiliasi deployment oleh tim backend. Assessment tidak menerapkan migration tersebut dan tidak menganggap perbedaan ledger sebagai izin untuk menjalankan `db push`.


## Revalidasi pada source PR #320 — 14 Desember 2026

Addendum ini memperbarui bukti repository dan katalog yang mendasari assessment 29–30 November. Source code pada head PR `4f2164bbb407fdbb1bf83b5d6253d6c405c2277b` sama dengan head code `c1124028fe9b1dade10cb3b61d472d7f5a6f4fde`; commit setelah head code hanya memperbarui dokumentasi baca-saja. PR #320 masih open/draft.

### Existing System Analysis — hasil verifikasi ulang

- `supabase/migrations/20261117000000_finance_runtime.sql` tetap mendefinisikan `finance_ledger` sebagai satu baris per sumber dengan satu `amount`, `entry_type`, dan `source_type`; tidak ada akun, header/baris jurnal, nilai debit/kredit, atau kendala saldo seimbang.
- `supabase/migrations/20261203000000_cooperative_finance_posting.sql` secara eksplisit menyebut akuntansi double-entry sebagai domain terpisah, serta menjelaskan bahwa arus dompet koperasi adalah cashbook/subledger kustodian. `src/server/supabaseFinance.ts` masih membaca dan menulis tagihan, pengeluaran, serta ledger operasional, bukan jurnal akun.
- Pencarian migration dan katalog tabel pada seluruh schema VQE dan PTSAS menemukan `finance_bills`, `finance_expenses`, `finance_ledger`, `finance_controls`, tabel permintaan Finance, RKAT, dan subledger wallet; tidak ditemukan tabel bernama CoA, journal, account balance, fiscal period, atau trial balance. Ini metadata nama tabel, bukan bukti bahwa DDL lengkap kedua environment identik.
- Consumer lama `finance_ledger` tetap dipakai oleh snapshot dashboard, posting Koperasi, budget actual, penetapan unit transaksi lama, dan halaman Finance. Peran Finance tidak berubah menjadi GL: jangan mengganti atau menghapus ledger ini.

### Capability Mapping Matrix — status terkini

| Kapabilitas | Klasifikasi terkini | Bukti dan batas |
| --- | --- | --- |
| Tagihan, bukti pembayaran, kuitansi, permohonan/persetujuan pengeluaran | Already Implemented untuk workflow operasional | Migration Finance, API/server Finance, Storage privat, dan seri kuitansi tersedia; bukan pencatatan jurnal atau pengakuan akuntansi. |
| `finance_ledger`, cashbook, dan subledger saldo titipan | Already Implemented untuk pencatatan operasional | Satu nominal per sumber transaksi dan consumer existing harus dipertahankan; tidak ada pasangan debit/kredit. |
| RKAT, persetujuan, unit, actual-versus-budget | Already Implemented untuk anggaran operasional; Needs Integration untuk actual GL/akrual | Actual bersumber dari pengeluaran yang diposting ke cashbook, bukan saldo akun. |
| Hak akses Finance per tab, tindakan, dan data | Needs Optimization sebelum accounting | Source PR memuat izin Finance terpisah; tetapi belum ada izin CoA, jurnal, posting, periode, reversal, laporan GL, atau persetujuan jurnal. `Pegawai` saat ini dibatasi pada HRIS, Koperasi, Laundry, dan Donasi, bukan Finance. |
| CoA, jurnal umum, saldo pembuka, GL seimbang, neraca saldo, laporan formal, kalender/penutupan periode | Needs Extension | Tidak ditemukan model, API, migration, atau consumer untuk kemampuan tersebut pada source terkini maupun katalog tabel yang diperiksa. |
| Cicilan dan aging piutang; AP/vendor invoice/pembayaran | Needs Integration / Needs Extension | Bill, pengeluaran, dan direktori pemasok bukan alokasi pembayaran bertahap atau subledger piutang/utang. |
| Donasi, wakaf, aset, stok/HPP, payroll dan konsolidasi | Needs Integration / Unknown / Requires Verification | Record operasional tersedia pada beberapa modul, tetapi aturan pengakuan, kepemilikan, pembatasan dana, payroll, dan status badan hukum belum ditetapkan/terhubung ke GL. |
| Penagihan SaaS vendor | Not Applicable pada model instalasi per pelanggan | Produk diarahkan ke instalasi pelanggan VPS/on-premise, bukan SaaS ERP vendor. |

Baris capability mapping rinci sebelumnya tetap berlaku. Pemeriksaan head terkini tidak menemukan perubahan yang membuat cashbook setara dengan GL atau mengubah kategori kesenjangan utama.

### Accounting Compliance Gap Analysis

- Kesimpulan lama diperkuat: source tidak menyediakan double-entry, trial balance, jurnal posted yang immutable, opening balance per akun, period close, rekonsiliasi kas/bank, atau statement berbasis saldo akun. Karena itu aplikasi belum dapat dinyatakan menghasilkan laporan keuangan formal yang sesuai kerangka akuntansi pelanggan.
- RBAC umum pada source kini mengelola 434 izin untuk 7 role. Registry Finance saat ini tetap mencakup tagihan, pengeluaran, ledger, bukti bayar, lock, serta ekspor saja; ini bukan kontrol per akun jurnal atau pemisahan tugas accounting.
- Kerangka laporan, badan hukum, basis akrual, pengakuan SPP/uang muka, dana terikat, wakaf, aset, pajak, payroll, dan periode fiskal tetap memerlukan keputusan pemilik produk dan akuntan. Dokumen ini tidak memberi opini kepatuhan.

### Cross-Module Integration Analysis dan perubahan minimal

- Alur operasional tetap dapat menjadi sumber event untuk integrasi masa depan, tetapi posting harus mengikuti kebijakan yang disepakati. Koperasi wallet tetap dicatat sebagai kewajiban titipan; top-up tidak boleh otomatis menjadi pendapatan.
- Jika disetujui kelak, rancang GL sebagai domain additive yang terpisah, referensikan ID sumber Finance yang sudah ada, gunakan idempotensi/atomicity, pertahankan audit dan consumer, serta hasilkan laporan baru yang dapat direkonsiliasi dengan cashbook. Tidak ada rekomendasi untuk mengubah `finance_ledger` menjadi tabel jurnal.
- Audit privilege dan RLS untuk objek accounting baru harus mencakup tenant, badan hukum, unit, dana, field sensitif, maker-checker, posting, reversal, periode tertutup, dan ekspor; role `Pegawai` tidak boleh diberi Finance secara otomatis.

### Impact, compatibility, migration, testing, dan roadmap

- Source PR #320 serta VQE sama-sama memiliki 177 versi migration yang cocok 177/177. PTSAS Production masih memiliki 100 entri; 77 versi source belum tercatat, 49 di antaranya berada sebelum atau sama dengan high-water `20270316000000`. Tabel `finance_legacy_unit_assignment_requests` hanya ditemukan di VQE, terkait `20270131000000_finance_legacy_unit_assignment.sql`. Ledger dan snapshot tabel bukan bukti urutan replay yang aman atau data Production kompatibel.
- CI run [49148328235](https://github.com/hamdanfaiz/ERP4-Pesantren/actions/runs/49148328235) lulus 3/3 job. Job mencakup test dashboard cash-flow/tren, unit scope/filter Finance, Finance/PPDB Storage, migration replay, API/tenant, pgTAP, serta backup/restore database lokal sintetis. Tidak ada tes GL untuk dijalankan karena domain GL belum diimplementasikan; backup/restore CI bukan backup Production.
- Revalidasi di atas menggunakan source, migration, metadata tabel dan hasil CI; tidak membaca baris Finance aplikasi dan tidak mengubah database, Auth, Storage, feature flag, atau deployment. DDL lengkap PTSAS, bukti restore PTSAS, dan legal/accounting policy pelanggan tetap belum diverifikasi.
- Roadmap assessment tetap: putuskan entitas dan standar bersama akuntan → setujui recognition/fund/period policy → tinjau desain additive dan kompatibilitas semua consumer → implementasi setelah persetujuan eksplisit → uji migration/API/RLS/replay/reconciliation pada staging → UAT akuntan → deployment customer. Pada tahap ini tidak ada implementasi accounting yang dilakukan.

### Decisions Requiring Approval

Keputusan akuntansi, entitas hukum, alokasi pendapatan/uang muka/cicilan/refund, donor terikat, wakaf, aset, payroll, transaksi antar-entitas, kalender fiskal, profil laporan, dan prioritas pilot yang dicantumkan pada bagian sebelumnya masih terbuka. Revalidasi source tidak menggantikan persetujuan itu dan tidak memulai pembangunan GL.

**Kesimpulan revalidasi:** assessment capability Finance operasional masih relevan pada source PR #320. Sistem belum memiliki General Ledger double-entry dan belum siap menghasilkan laporan keuangan formal. Pertahankan `finance_ledger` beserta consumer; seluruh usulan accounting tetap menunggu peninjauan dan persetujuan terpisah.