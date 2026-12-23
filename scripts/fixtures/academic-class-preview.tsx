import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { AcademicClassReportPreview } from "../../src/components/AcademicClassReportPreview";
import { academicClassReportCards } from "../../src/lib/academicReportExport";
import "../../src/index.css";

const student = { studentName: "Santri Uji A", nis: "001", className: "VII", status: "published", comment: "",
  lines: [{ subject: "Fikih", assessmentType: "Ujian", category: "Summative", score: 85, remedialStatus: "None" }] };
const cards = academicClassReportCards([student, { ...student, studentName: "Santri Uji B", nis: "002" }], "Semester 1", "VII");
function Fixture() {
  const [open, setOpen] = useState(true);
  return open ? <AcademicClassReportPreview cards={cards} filename="kelas.pdf" onClose={() => setOpen(false)} /> : <p id="closed">Ditutup</p>;
}
createRoot(document.getElementById("root")!).render(<Fixture />);
