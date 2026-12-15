-- Minimal synthetic schemas for the two source migrations under test.
-- Run only in a newly created, isolated local database.
CREATE TABLE public.students (
  tenant_id uuid NOT NULL, id uuid NOT NULL, room_id text, building_id text,
  PRIMARY KEY (tenant_id, id)
);
CREATE TABLE public.master_data_records (
  tenant_id uuid NOT NULL, id text NOT NULL, category text NOT NULL, name text NOT NULL,
  PRIMARY KEY (tenant_id, id, category)
);
CREATE TABLE public.student_room_assignment_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL, student_id uuid NOT NULL,
  event_type text NOT NULL CONSTRAINT student_room_assignment_history_event_type_check
    CHECK (event_type IN ('initial_assignment','assigned','moved','unassigned','building_changed')),
  previous_room_id text, previous_room_name text, room_id text, room_name text,
  previous_building_id text, previous_building_name text, building_id text, building_name text,
  changed_by uuid,
  change_source text NOT NULL CONSTRAINT student_room_assignment_history_change_source_check
    CHECK (change_source IN ('boarding_runtime','master_data','legacy_import','ppdb_onboarding','system')),
  changed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, student_id) REFERENCES public.students (tenant_id, id),
  CHECK (previous_room_id IS DISTINCT FROM room_id OR previous_building_id IS DISTINCT FROM building_id)
);
CREATE TABLE public.tahfidz_records (
  id integer PRIMARY KEY, surah_name text NOT NULL, ayah_start integer, ayah_end integer
);
INSERT INTO public.master_data_records VALUES
 ('00000000-0000-0000-0000-000000000001','KMR-01','Kamar','Kamar A'),
 ('00000000-0000-0000-0000-000000000001','GED-01','Gedung','Gedung A'),
 ('00000000-0000-0000-0000-000000000002','KMR-01','Kamar','Kamar B'),
 ('00000000-0000-0000-0000-000000000002','GED-01','Gedung','Gedung B');
INSERT INTO public.students VALUES
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000101','KMR-01','GED-01'),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000102','KMR-01','GED-01'),
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000103',NULL,'GED-01'),
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000104',NULL,NULL);
INSERT INTO public.student_room_assignment_history
 (tenant_id,student_id,event_type,room_id,building_id,change_source)
 VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000101',
 'assigned','KMR-01','GED-01','system');
INSERT INTO public.tahfidz_records VALUES
 (1,'  al-baqarah  ',1,5), (2,'Surah lama tidak dikenal',1,3), (3,'Al-Fatihah',1,9);
