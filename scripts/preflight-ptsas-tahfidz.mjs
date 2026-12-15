import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migration = 'supabase/migrations/20270320000000_tahfidz_quran_surah_catalog.sql';

export function readSurahCatalog(base = root) {
  const sql = readFileSync(path.join(base, migration), 'utf8');
  const match = sql.match(/\$quran_catalog\$([\s\S]*?)\$quran_catalog\$/);
  if (!match) throw new Error('Katalog Surah tidak ditemukan pada migrasi.');
  const rows = JSON.parse(match[1]);
  if (rows.length !== 114 || new Set(rows.map(r => r.surah_number)).size !== 114
    || new Set(rows.map(r => r.name_latin.toLowerCase())).size !== 114
    || rows.some(r => !Number.isInteger(r.surah_number) || r.surah_number < 1 || r.surah_number > 114
      || !Number.isInteger(r.ayah_count) || r.ayah_count < 1 || r.ayah_count > 286
      || typeof r.name_latin !== 'string' || !r.name_latin || /[\\\u0000]/.test(r.name_latin))
    || rows.reduce((sum, r) => sum + r.ayah_count, 0) !== 6236) {
    throw new Error('Katalog Surah tidak valid.');
  }
  return rows;
}

export function buildTahfidzPreflight(rows = readSurahCatalog()) {
  const values = rows.map(r => '(' + r.surah_number + ", '" + r.name_latin.replaceAll("'", "''") + "', " + r.ayah_count + ')').join(',\n');
  return "-- PTSAS aggregate-only preview of the source catalog mapping. Confirm target and use a read-only transaction with a short timeout.\n"
    + "WITH catalog(surah_number, name_latin, ayah_count) AS (VALUES\n" + values + "\n), records AS (\n"
    + "  SELECT r.ayah_start, r.ayah_end, r.performed_at, c.surah_number, c.ayah_count,\n"
    + "    s.id IS NOT NULL AS student_exists, h.id IS NOT NULL AS halaqah_exists\n"
    + "  FROM public.tahfidz_records r LEFT JOIN catalog c ON lower(btrim(r.surah_name)) = lower(c.name_latin)\n"
    + "  LEFT JOIN public.students s ON s.tenant_id = r.tenant_id AND s.id = r.student_id\n"
    + "  LEFT JOIN public.tahfidz_halaqahs h ON h.tenant_id = r.tenant_id AND h.id = r.halaqah_id\n"
    + "  WHERE r.activity_type = 'Ziyadah'\n"
    + ") SELECT jsonb_build_object(\n"
    + "  'ziyadah_records', count(*),\n"
    + "  'unmatched_surah', count(*) FILTER (WHERE surah_number IS NULL),\n"
    + "  'invalid_range', count(*) FILTER (WHERE ayah_start IS NULL OR ayah_end IS NULL OR ayah_start < 1 OR ayah_end < ayah_start OR ayah_end > ayah_count),\n"
    + "  'missing_tenant_references', count(*) FILTER (WHERE NOT student_exists OR NOT halaqah_exists),\n"
    + "  'missing_performed_at', count(*) FILTER (WHERE performed_at IS NULL),\n"
    + "  'projection_rows_upper_bound', coalesce(sum(ayah_end::bigint - ayah_start::bigint + 1) FILTER\n"
    + "    (WHERE surah_number IS NOT NULL AND ayah_start >= 1 AND ayah_end >= ayah_start AND ayah_end <= ayah_count), 0)\n"
    + ") AS aggregate_preflight FROM records;";
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== '--emit') throw new Error('Gunakan --emit untuk menghasilkan SELECT baca-saja.');
  console.log(buildTahfidzPreflight());
}
