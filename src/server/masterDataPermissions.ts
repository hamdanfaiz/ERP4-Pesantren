import { isRolePermissionAllowed, type UserRole } from "../rbac";

type MasterDataPermissionActor = {
  role: string;
  modulePermissions?: Record<string, boolean> | null;
};

const STRUCTURE_TAB_PERMISSIONS: Readonly<Record<string, string>> = {
  Gedung: "master-data.tab.buildings",
  Kamar: "master-data.tab.rooms",
  Kelas: "master-data.tab.classes",
};

export function getMasterDataStructureTabPermission(category: unknown): string | null {
  return STRUCTURE_TAB_PERMISSIONS[String(category || "")] || null;
}

/** Keep structure lookups tenant-scoped and limit each user to the categories they can open. */
export function projectMasterDataStructureRecords<T extends { category?: unknown }>(
  actor: MasterDataPermissionActor,
  records: T[],
): T[] {
  const role = actor.role as UserRole;
  const canReadStudentRelations = isRolePermissionAllowed(role, "master-data.tab.students", actor.modulePermissions);
  const canReadStructureMap = isRolePermissionAllowed(role, "master-data.tab.structure-map", actor.modulePermissions);
  if (canReadStudentRelations || canReadStructureMap) return records;
  return records.filter((record) => {
    const tabPermission = getMasterDataStructureTabPermission(record.category);
    return Boolean(tabPermission && isRolePermissionAllowed(role, tabPermission, actor.modulePermissions));
  });
}

type MasterDataStudentFieldGroup = "identifiers" | "contact" | "personalDetails" | "health";

const STUDENT_SENSITIVE_FIELD_GROUPS: Readonly<Record<string, MasterDataStudentFieldGroup>> = {
  nik: "identifiers",
  nis: "identifiers",
  nisn: "identifiers",
  hasnik: "identifiers",
  hasnis: "identifiers",
  hasnisn: "identifiers",
  studentnumber: "identifiers",
  studentnis: "identifiers",
  studentcode: "identifiers",
  studentid: "identifiers",
  studentrecordid: "identifiers",
  nationalid: "identifiers",
  nationalidentity: "identifiers",
  identitynumber: "identifiers",
  registrationid: "identifiers",
  identifier: "identifiers",
  qrcode: "identifiers",
  barcode: "identifiers",
  identity: "identifiers",
  identities: "identifiers",
  identifiers: "identifiers",
  studentidentity: "identifiers",
  phone: "contact",
  contactphone: "contact",
  mobile: "contact",
  mobilephone: "contact",
  telephone: "contact",
  email: "contact",
  contactemail: "contact",
  parentname: "contact",
  parentphone: "contact",
  parentemail: "contact",
  whatsappphone: "contact",
  address: "contact",
  addressline: "contact",
  postalcode: "contact",
  zipcode: "contact",
  country: "contact",
  province: "contact",
  regency: "contact",
  district: "contact",
  subdistrict: "contact",
  village: "contact",
  kelurahan: "contact",
  kecamatan: "contact",
  kabupaten: "contact",
  city: "contact",
  guardianname: "contact",
  guardianphone: "contact",
  guardianemail: "contact",
  guardianid: "contact",
  wali: "contact",
  waliid: "contact",
  walisantriid: "contact",
  guardian: "contact",
  fathername: "contact",
  fatherphone: "contact",
  mothername: "contact",
  motherphone: "contact",
  parent: "contact",
  parents: "contact",
  family: "contact",
  emergencycontact: "contact",
  emergencycontacts: "contact",
  emergencyname: "contact",
  emergencyphone: "contact",
  emergencyemail: "contact",
  contact: "contact",
  contacts: "contact",
  contactinfo: "contact",
  contactdetails: "contact",
  primarycontact: "contact",
  contactperson: "contact",
  familycontact: "contact",
  familycontacts: "contact",
  studentname: "contact",
  studentgrade: "contact",
  santriids: "contact",
  relation: "contact",
  relationship: "contact",
  gender: "personalDetails",
  dob: "personalDetails",
  dateofbirth: "personalDetails",
  birthdate: "personalDetails",
  pob: "personalDetails",
  placeofbirth: "personalDetails",
  birthplace: "personalDetails",
  religion: "personalDetails",
  previousschool: "personalDetails",
  fatherjob: "personalDetails",
  motherjob: "personalDetails",
  fathereducation: "personalDetails",
  mothereducation: "personalDetails",
  familyincome: "personalDetails",
  familyincomerange: "personalDetails",
  occupation: "personalDetails",
  income: "personalDetails",
  education: "personalDetails",
  enrolled: "personalDetails",
  enrollmentdate: "personalDetails",
  dateofadmission: "personalDetails",
  familyprofile: "personalDetails",
  socioeconomics: "personalDetails",
  socioeconomicprofile: "personalDetails",
  personaldetails: "personalDetails",
  personaldata: "personalDetails",
  biodata: "personalDetails",
  nationality: "personalDetails",
  maritalstatus: "personalDetails",
  medical: "health",
  medicalhistory: "health",
  medicalrecord: "health",
  medicalrecords: "health",
  medicalcondition: "health",
  medicalconditions: "health",
  healthdata: "health",
  medicalnotes: "health",
  bloodtype: "health",
  allergies: "health",
  allergy: "health",
  medications: "health",
  medication: "health",
  prescription: "health",
  prescriptions: "health",
  treatment: "health",
  treatments: "health",
  healthnotes: "health",
  health: "health",
  healthprofile: "health",
  healthrecords: "health",
  medicalprofile: "health",
  diagnosis: "health",
  diagnoses: "health",
  chroniccondition: "health",
  disability: "health",
  immunization: "health",
  immunizations: "health",
  emergencymedicalinfo: "health",
};

const STUDENT_NON_SENSITIVE_ROOT_FIELDS = new Set([
  "id", "supabaseid", "sourcerecordid", "tenantid", "type", "name",
  "grade", "classid", "classname", "roomid", "room", "dormitoryid", "dormitory", "status",
  "createdat", "updatedat", "gradeordepartment", "gradelevelreferenceid", "class", "academicyear", "schoolyear",
  "halaqah", "halaqahid", "unitid",
]);

const STUDENT_PERMISSION_GROUPS: Readonly<Record<MasterDataStudentFieldGroup, string>> = {
  identifiers: "master-data.field.student-identifiers",
  contact: "master-data.field.student-contact",
  personalDetails: "master-data.field.student-personal-details",
  health: "master-data.field.student-health",
};

function normalizeStudentFieldKey(key: string) {
  return key.replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function projectNestedStudentFields(
  value: unknown,
  canReadGroup: Readonly<Record<MasterDataStudentFieldGroup, boolean>>,
  strictUnknownFields: boolean,
  inheritedGroup?: MasterDataStudentFieldGroup,
): unknown {
  if (Array.isArray(value)) return value.map((item) => projectNestedStudentFields(item, canReadGroup, strictUnknownFields, inheritedGroup));
  if (!value || typeof value !== "object") return value;

  const projected: Record<string, unknown> = {};
  for (const [key, nestedValue] of Object.entries(value as Record<string, unknown>)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    const normalizedKey = normalizeStudentFieldKey(key);
    const declaredGroup = STUDENT_SENSITIVE_FIELD_GROUPS[normalizedKey];
    const group = declaredGroup || inheritedGroup;
    if (group && !canReadGroup[group]) continue;
    if (strictUnknownFields && !declaredGroup && !STUDENT_NON_SENSITIVE_ROOT_FIELDS.has(normalizedKey)) continue;
    projected[key] = projectNestedStudentFields(nestedValue, canReadGroup, strictUnknownFields, group);
  }
  return projected;
}

/** Project student contact, identity, and health groups before they leave the API. */
export function projectMasterDataStudentFields(actor: MasterDataPermissionActor, value: Record<string, unknown>): Record<string, unknown> {
  const role = actor.role as UserRole;
  const canReadGroup = Object.fromEntries(
    (Object.entries(STUDENT_PERMISSION_GROUPS) as Array<[MasterDataStudentFieldGroup, string]>).map(([group, permissionId]) => [
      group,
      isRolePermissionAllowed(role, permissionId, actor.modulePermissions),
    ]),
  ) as Record<MasterDataStudentFieldGroup, boolean>;
  const strictUnknownFields = Object.values(canReadGroup).some((canRead) => !canRead);
  const record = projectNestedStudentFields(value, canReadGroup, strictUnknownFields) as Record<string, unknown>;
  const canReadIdentifiers = canReadGroup.identifiers;
  if (!canReadIdentifiers) {
    record.hasNik = false;
    record.hasNis = false;
    record.hasNisn = false;
  }
  return record;
}
