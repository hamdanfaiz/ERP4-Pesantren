# Revalidasi paritas PR #1–#11

Snapshot GitHub 15 Desember 2026. `main` berada pada `f07d362e`, sedangkan source pemeriksaan adalah branch PR #320. Semua PR #1–#11 berstatus closed dan tidak merged. Perbandingan commit menunjukkan setiap head lama tidak menjadi ancestor langsung `main`. PR #38, #39, #40, #101 dan #106 berstatus merged.

Riwayat lama saling bertumpuk. [Matriks paritas historis](PR11_TO_PR13_FEATURE_PARITY.md) memetakan implementasi pengganti pada cutover. Pemeriksaan berikut menghubungkan tujuan PR lama dengan source dan aset uji saat ini. Keberadaan berkas saja belum membuktikan seluruh perilaku lama setara.

| PR | Cakupan awal | Padanan dan bukti pemeriksaan |
|---|---|---|
| #1 | Fondasi tenant PPDB | [tenant profile](../../../supabase/migrations/20261023000000_tenant_profile_foundation.sql), [uji isolasi](../../../supabase/tests/tenant_isolation.test.sql) |
| #2 | Kesiapan komersial dan mandiri | [Commercial Readiness](../00_PRODUCT/COMMERCIAL_READINESS.md), [checkpoint terbaru](../00_PRODUCT/PROJECT_CHECKPOINT_2026-12-15.md) |
| #3 | Penyediaan akun tenant | [identity store](../../../src/server/identityStore.ts), [provisioning](../../../scripts/provision-tenant-admin.mjs), [uji bootstrap](../../../supabase/tests/tenant_admin_bootstrap.test.sql) |
| #4 | Deployment mandiri | [Dockerfile](../../../Dockerfile), [Compose](../../../docker-compose.yml), [uji konfigurasi](../../../scripts/test-customer-compose-env.mjs); CI membangun image dan memeriksa Compose |
| #5 | PPDB publik | [API](../../../src/server/supabasePublicPpdb.ts), [validasi](../../../scripts/test-public-ppdb-validation.ts), [pgTAP](../../../supabase/tests/public_ppdb_runtime.test.sql) |
| #6 | Rencana migrasi Firebase | [Inventaris migrasi](../06_DATABASE/FIRESTORE_TO_SUPABASE_MIGRATION_INVENTORY.md), [penjaga runtime](../../../scripts/test-supabase-runtime-no-firebase.mjs). Dokumen rencana awal telah digantikan. |
| #7 | Alur admin PPDB | [API](../../../src/server/supabasePpdb.ts), [uji tahap](../../../scripts/test-ppdb-bulk-stage.ts), [uji impor](../../../scripts/test-supabase-ppdb-import.ts) |
| #8 | Data Induk dan onboarding | [API](../../../src/server/supabaseOnboarding.ts), [uji NIS serentak](../../../scripts/test-nis-concurrency.mjs), [uji onboarding](../../../scripts/test-ppdb-onboarding-rooms.ts) |
| #9 | Keuangan tenant | [API](../../../src/server/supabaseFinance.ts), [pgTAP](../../../supabase/tests/finance_runtime.test.sql); ledger operasional tetap dipertahankan |
| #10 | Alur pembayaran PPDB dan bukti | [penyimpanan bukti](../../../src/server/financeProofStorage.ts), [uji Storage](../../../scripts/test-finance-storage-http.mjs), [pgTAP dokumen](../../../supabase/tests/ppdb_document_storage.test.sql) |
| #11 | Perluasan cutover tenant | [API Tahfidz](../../../src/server/supabaseTahfidz.ts), [uji API Tahfidz](../../../scripts/test-tahfidz-runtime-http.mjs), [matriks UAT](../00_PRODUCT/MODULE_UAT_MATRIX_2026-12-15.md), [uji RBAC](../../../scripts/test-rbac-permissions.ts) |

CI dan UAT sintetis memeriksa banyak jalur pengganti. Penilaian perilaku historis secara menyeluruh pada hosting dan migrasi data aktual tetap memerlukan bukti tersendiri. Jangan menggabungkan branch lama secara berurutan karena dapat mengembalikan implementasi dan migrasi yang sudah digantikan.
