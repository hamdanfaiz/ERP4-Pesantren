export type StaffAttendanceStatus = "present" | "late" | "absent" | "leave" | "remote";
export type StaffAttendanceRecord = { employeeId: string; workDate: string; status: StaffAttendanceStatus };
export type StaffAttendanceEmployee = { id: string; employeeNumber: string; fullName: string; organizationUnitId: string | null };
export type StaffAttendanceRecap = StaffAttendanceEmployee & Record<StaffAttendanceStatus, number> & { total: number };

export function validAttendanceRange(start: string, end: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  return valid(start) && valid(end) && start <= end && Date.parse(end) - Date.parse(start) <= 365 * 86400000;
}

/** Count recorded days only. A missing record does not imply absence. */
export function buildStaffAttendanceRecap(employees: StaffAttendanceEmployee[], records: StaffAttendanceRecord[], start: string, end: string, unitId = ""): StaffAttendanceRecap[] {
  if (!validAttendanceRange(start, end)) return [];
  const rows = new Map<string, StaffAttendanceRecap>();
  for (const employee of employees) {
    if (unitId && employee.organizationUnitId !== unitId) continue;
    rows.set(employee.id, { ...employee, present: 0, late: 0, absent: 0, leave: 0, remote: 0, total: 0 });
  }
  for (const record of records) {
    const row = rows.get(record.employeeId);
    if (!row || record.workDate < start || record.workDate > end || !(record.status in row)) continue;
    if (!["present", "late", "absent", "leave", "remote"].includes(record.status)) continue;
    row[record.status] += 1;
    row.total += 1;
  }
  return [...rows.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, "id-ID") || a.id.localeCompare(b.id));
}
