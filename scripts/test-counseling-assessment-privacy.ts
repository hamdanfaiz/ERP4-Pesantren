import assert from "node:assert/strict";
import { buildCounselingAssessmentReport, type CounselingAssessmentForm } from "../src/server/supabaseCounselingAssessments";
import { createCounselingAssessmentTemplate, hasUnconfiguredPmbChoices, listCounselingAssessmentTemplates } from "../src/lib/counselingAssessmentTemplates";

const form: CounselingAssessmentForm = {
  id: "form-1", code: "PMB-2027-01", title: "Penelusuran Minat dan Bakat",
  assessmentType: "interest_talent", description: "Pemetaan minat", status: "published",
  createdAt: "2027-01-02T00:00:00.000Z", publishedAt: "2027-01-02T00:00:00.000Z",
  counselorCount: 1, assignmentCount: 10, submittedCount: 10,
  questions: [
    { id: "q-career", prompt: "Bidang yang diminati", domain: "career", options: [
      { id: "a", label: "Sains", score: 2, outcomeCode: "science" },
      { id: "b", label: "Sosial", score: 1, outcomeCode: "social" },
    ] },
    { id: "q-learning", prompt: "Cara belajar", domain: "learning", options: [
      { id: "a", label: "Visual", score: 2 },
      { id: "b", label: "Praktik", score: 1 },
    ] },
  ],
};

const short = buildCounselingAssessmentReport(form, Array.from({ length: 4 }, () => ({ answers: { "q-career": "a", "q-learning": "a" } })));
assert.equal(short.suppressed, true);
assert.deepEqual(short.questions, []);
assert.deepEqual(short.domains, []);

const mixed = buildCounselingAssessmentReport(form, [
  ...Array.from({ length: 4 }, () => ({ answers: { "q-career": "a", "q-learning": "a" }, student_class_id: "KELAS-RAHASIA" })),
  { answers: { "q-career": "b", "q-learning": "a" }, student_class_id: "KELAS-RAHASIA" },
]);
assert.equal(mixed.questions[0].suppressed, true);
assert.equal(mixed.questions[0].options.every((option) => option.count === null && option.percent === null), true);
assert.equal(mixed.domains.find((item) => item.domain === "career")?.mappingSuppressed, true);
assert.deepEqual(mixed.domains.find((item) => item.domain === "career")?.mappedOutcomes, []);
assert.equal(mixed.questions[1].suppressed, false);
assert.equal(mixed.questions[1].options[0].count, 5);
assert.deepEqual(mixed.groups, [{ dimension: "class", groupCount: 1, responseCount: 5 }]);
assert.equal(JSON.stringify(mixed).includes("KELAS-RAHASIA"), false);
assert.deepEqual(mixed.groupMappings, []);

const protectedGroup = buildCounselingAssessmentReport(form, [
  ...Array.from({ length: 4 }, () => ({ answers: { "q-career": "a", "q-learning": "a" }, student_class_id: "class-private", student_class_label: "Kelas Tertutup" })),
  { answers: { "q-career": "b", "q-learning": "a" }, student_class_id: "class-private", student_class_label: "Kelas Tertutup" },
]);
assert.equal(protectedGroup.groupMappings[0]?.domains.find((item) => item.domain === "career")?.mappingSuppressed, true);
assert.deepEqual(protectedGroup.groupMappings[0]?.domains.find((item) => item.domain === "career")?.mappedOutcomes, []);

const cohort = buildCounselingAssessmentReport(form, Array.from({ length: 10 }, (_, index) => ({
  answers: { "q-career": index < 5 ? "a" : "b", "q-learning": index < 5 ? "a" : "b" },
  student_class_id: index < 5 ? "KELAS-PRIVATE-A" : "KELAS-PRIVATE-B",
  student_class_label: index < 5 ? "Kelas VII A" : "Kelas VII B",
  student_cohort_year: index < 5 ? 2025 : 2026,
  student_grade: "VII", student_room_id: `ROOM-PRIVATE-${index < 5 ? "A" : "B"}`,
  student_room_label: index < 5 ? "Asrama Putri A" : "Asrama Putri B",
})));
assert.equal(cohort.suppressed, false);
assert.equal(cohort.questions[0].suppressed, false);
assert.deepEqual(cohort.questions[0].options.map((option) => option.count), [5, 5]);
assert.deepEqual(cohort.groups.find((item) => item.dimension === "class"), { dimension: "class", groupCount: 2, responseCount: 10 });
assert.equal(JSON.stringify(cohort).includes("PRIVATE"), false);
const classMapping = cohort.groupMappings.find((item) => item.dimension === "class" && item.label === "Kelas VII A");
assert.equal(classMapping?.responseCount, 5);
assert.deepEqual(classMapping?.domains.find((item) => item.domain === "career")?.mappedOutcomes.map((item) => [item.label, item.count, item.percent]), [["Sains", 5, 100]]);
assert.equal(cohort.groupMappings.some((item) => item.dimension === "room" && item.label === "Asrama Putri B"), true);
assert.deepEqual(cohort.groupMappings.filter((item) => item.dimension === "cohort").map((item) => [item.label, item.responseCount]), [["Angkatan 2025", 5], ["Angkatan 2026", 5]]);
assert.equal(cohort.groupMappings.some((item) => item.label.includes("PRIVATE") || item.label.includes("ROOM-")), false);

assert.throws(() => buildCounselingAssessmentReport(form, Array.from({ length: 5 }, () => ({ answers: { "q-career": "unknown", "q-learning": "a" } }))), /Jawaban tersimpan tidak cocok/);

const templates = listCounselingAssessmentTemplates();
assert.equal(templates.some((template) => template.id === "career-plan"), true);
const careerPlan = createCounselingAssessmentTemplate("career-plan");
assert.ok(careerPlan);
assert.equal(careerPlan.assessmentType, "interest_talent");
assert.equal(careerPlan.title.includes("Santri Aktif"), true);
assert.equal(careerPlan.questions.length, 7);
assert.equal(careerPlan.questions.every((question) => question.domain === "career"), true);
assert.equal(careerPlan.questions.every((question) => question.options.length >= 2 && question.options.length <= 8), true);
assert.equal(careerPlan.questions.find((question) => question.id === "target-university")?.prompt.includes("Universitas"), true);
assert.equal(careerPlan.questions.find((question) => question.id === "target-university")?.options[0].label.includes("universitas tujuan 1"), true);
assert.equal(careerPlan.questions.find((question) => question.id === "target-study-program")?.prompt.includes("Program studi"), true);
assert.equal(careerPlan.questions.find((question) => question.id === "target-study-program")?.options[0].label.includes("program studi/jurusan 1"), true);
assert.equal(hasUnconfiguredPmbChoices(careerPlan.questions), true);
assert.equal(careerPlan.description.includes("studi lanjut"), true);
assert.equal(careerPlan.description.includes("santri aktif"), false);
assert.equal(careerPlan.description.includes("alumni"), false);
assert.deepEqual(careerPlan.questions[0].options.map((choice) => choice.label), [
  "Perguruan tinggi melalui SNBP",
  "Perguruan tinggi melalui SNBT/UTBK",
  "Sekolah kedinasan",
  "Pondok atau pesantren lanjutan",
  "Perguruan tinggi melalui jalur lain",
  "Bekerja atau mengikuti pemagangan",
  "Membangun usaha",
  "Masih mengeksplorasi pilihan",
]);
assert.equal(careerPlan.description.includes("rekap kelompok"), false);
assert.equal(createCounselingAssessmentTemplate("missing"), null);
const editedCareerPlan = createCounselingAssessmentTemplate("career-plan")!;
editedCareerPlan.questions[0].options[0].label = "Perubahan lokal";
assert.equal(createCounselingAssessmentTemplate("career-plan")!.questions[0].options[0].label, "Perguruan tinggi melalui SNBP");
editedCareerPlan.questions.find((question) => question.id === "target-university")!.options = editedCareerPlan.questions.find((question) => question.id === "target-university")!.options.map((choice, index) => ({ ...choice, label: index < 6 ? `Universitas tujuan ${index + 1}` : choice.label }));
editedCareerPlan.questions.find((question) => question.id === "target-study-program")!.options = editedCareerPlan.questions.find((question) => question.id === "target-study-program")!.options.map((choice, index) => ({ ...choice, label: index < 6 ? `Program studi ${index + 1}` : choice.label }));
assert.equal(hasUnconfiguredPmbChoices(editedCareerPlan.questions), false);

const laisseg = createCounselingAssessmentTemplate("laisseg-follow-up");
assert.ok(laisseg);
assert.equal(laisseg.assessmentType, "service_evaluation");
assert.equal(laisseg.label.includes("LAISSEG"), true);
assert.equal(laisseg.questions.some((question) => question.id === "follow-up-period"), true);
assert.equal(laisseg.questions.some((question) => question.id === "service-satisfaction"), true);
assert.equal(laisseg.questions.some((question) => question.id === "service-impact"), true);
assert.equal(laisseg.questions.some((question) => question.options.some((choice) => choice.label.toLowerCase().includes("uraiannya") || choice.label.toLowerCase().includes("ceritakan"))), false);
assert.equal(listCounselingAssessmentTemplates().some((template) => template.id === "laisseg-follow-up"), true);

console.log("Counseling assessment privacy, cohort suppression, and active-student PMB template passed.");
