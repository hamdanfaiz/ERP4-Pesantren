import type { CounselingAssessmentQuestion } from "../services/counselingAssessmentApi";

export type CounselingAssessmentTemplate = {
  id: string;
  label: string;
  assessmentType: "interest_talent" | "service_evaluation";
  title: string;
  description: string;
  questions: CounselingAssessmentQuestion[];
};

const option = (id: string, label: string) => ({ id, label, score: 0 });

const CAREER_PLAN_TEMPLATE: CounselingAssessmentTemplate = {
  id: "career-plan",
  label: "PMB santri aktif — universitas dan jurusan",
  assessmentType: "interest_talent",
  title: "PMB — Pemetaan Minat, Universitas, dan Program Studi Santri Aktif",
  description: "Angket ini membantu santri mengenali minat dan merencanakan studi lanjut, termasuk universitas atau institusi tujuan, program studi atau jurusan, jalur, dan persiapan yang dibutuhkan.",
  questions: [
    {
      id: "career-path",
      prompt: "Rencana utama setelah menyelesaikan pendidikan saat ini?",
      domain: "career",
      options: [
        option("snbp", "Perguruan tinggi melalui SNBP"),
        option("snbt", "Perguruan tinggi melalui SNBT/UTBK"),
        option("service-academy", "Sekolah kedinasan"),
        option("advanced-pondok", "Pondok atau pesantren lanjutan"),
        option("other-higher-education", "Perguruan tinggi melalui jalur lain"),
        option("work", "Bekerja atau mengikuti pemagangan"),
        option("entrepreneurship", "Membangun usaha"),
        option("exploring", "Masih mengeksplorasi pilihan"),
      ],
    },
    {
      id: "career-focus",
      prompt: "Bidang studi atau pekerjaan yang paling ingin dijajaki?",
      domain: "career",
      options: [
        option("religious-education", "Studi keagamaan dan pendidikan"),
        option("health", "Kesehatan"),
        option("science-tech", "Sains dan teknologi"),
        option("social-humanities", "Sosial dan humaniora"),
        option("business", "Ekonomi dan bisnis"),
        option("arts-sports", "Seni dan olahraga"),
        option("vocational", "Kejuruan dan keterampilan praktis"),
        option("undecided", "Belum menentukan bidang"),
      ],
    },
    {
      id: "target-university",
      prompt: "Universitas atau institusi pendidikan mana yang paling ingin Anda tuju?",
      domain: "career",
      options: [
        option("university-1", "Ganti dengan universitas tujuan 1 sebelum diterbitkan"),
        option("university-2", "Ganti dengan universitas tujuan 2 sebelum diterbitkan"),
        option("university-3", "Ganti dengan universitas tujuan 3 sebelum diterbitkan"),
        option("university-4", "Ganti dengan universitas tujuan 4 sebelum diterbitkan"),
        option("university-5", "Ganti dengan universitas tujuan 5 sebelum diterbitkan"),
        option("university-6", "Ganti dengan universitas tujuan 6 sebelum diterbitkan"),
        option("university-undecided", "Belum menentukan universitas tujuan"),
        option("university-counseling", "Masih perlu membahas pilihan bersama konselor"),
      ],
    },
    {
      id: "target-study-program",
      prompt: "Program studi atau jurusan apa yang paling ingin Anda pelajari?",
      domain: "career",
      options: [
        option("study-program-1", "Ganti dengan program studi/jurusan 1 sebelum diterbitkan"),
        option("study-program-2", "Ganti dengan program studi/jurusan 2 sebelum diterbitkan"),
        option("study-program-3", "Ganti dengan program studi/jurusan 3 sebelum diterbitkan"),
        option("study-program-4", "Ganti dengan program studi/jurusan 4 sebelum diterbitkan"),
        option("study-program-5", "Ganti dengan program studi/jurusan 5 sebelum diterbitkan"),
        option("study-program-6", "Ganti dengan program studi/jurusan 6 sebelum diterbitkan"),
        option("study-program-undecided", "Belum menentukan program studi/jurusan"),
        option("study-program-counseling", "Masih perlu membahas pilihan bersama konselor"),
      ],
    },
    {
      id: "career-timeline",
      prompt: "Kapan Anda berencana mulai menempuh pilihan tersebut?",
      domain: "career",
      options: [
        option("within-year", "Dalam satu tahun"),
        option("one-to-two-years", "Dalam satu sampai dua tahun"),
        option("over-two-years", "Lebih dari dua tahun lagi"),
        option("timeline-uncertain", "Belum menentukan waktu"),
      ],
    },
    {
      id: "career-readiness",
      prompt: "Bagaimana kesiapan Anda saat ini untuk menjalankan rencana itu?",
      domain: "career",
      options: [
        option("ready", "Siap dan sudah mengetahui langkah berikutnya"),
        option("need-information", "Cukup siap, masih memerlukan informasi"),
        option("need-selection-guidance", "Memerlukan bimbingan jalur seleksi"),
        option("need-academic-preparation", "Memerlukan persiapan akademik"),
        option("need-portfolio", "Memerlukan persiapan tes, portofolio, atau administrasi"),
        option("need-work-experience", "Memerlukan pengalaman kerja atau magang"),
        option("not-sure", "Belum dapat menilai kesiapan"),
      ],
    },
    {
      id: "career-support",
      prompt: "Dukungan apa yang paling dibutuhkan berikutnya?",
      domain: "career",
      options: [
        option("pathway-information", "Informasi jalur studi dan persyaratan"),
        option("program-mapping", "Pemetaan program studi atau institusi"),
        option("exam-preparation", "Persiapan ujian atau seleksi"),
        option("advanced-pondok-guidance", "Informasi pendaftaran pondok lanjutan"),
        option("work-skills", "Pelatihan keterampilan kerja dan pemagangan"),
        option("portfolio-support", "Pendampingan portofolio atau berkas"),
        option("career-counseling", "Diskusi dengan konselor"),
        option("no-support", "Belum memerlukan dukungan tambahan"),
      ],
    },
  ],
};

const LAISSEG_FOLLOW_UP_TEMPLATE: CounselingAssessmentTemplate = {
  id: "laisseg-follow-up",
  label: "Evaluasi Proses & Hasil (LAISSEG) — tindak lanjut layanan",
  assessmentType: "service_evaluation",
  title: "Evaluasi Proses dan Hasil Layanan Konseling (LAISSEG)",
  description: "Evaluasi terstruktur untuk melihat pengalaman dan dampak layanan setelah beberapa bulan. Pilih periode tindak lanjut yang sesuai; jangan meminta uraian kasus rahasia dalam angket ini.",
  questions: [
    {
      id: "service-kind",
      prompt: "Jenis layanan yang Anda evaluasi?",
      domain: "personal",
      options: [
        option("classical", "Bimbingan klasikal"),
        option("group", "Bimbingan kelompok"),
        option("individual", "Konseling individu"),
        option("mediation", "Mediasi"),
        option("home-visit", "Kunjungan rumah"),
        option("other-service", "Layanan lainnya"),
      ],
    },
    {
      id: "follow-up-period",
      prompt: "Berapa lama setelah layanan Anda mengisi evaluasi ini?",
      domain: "personal",
      options: [
        option("one-to-two-months", "1–2 bulan"),
        option("three-to-six-months", "3–6 bulan"),
        option("over-six-months", "Lebih dari 6 bulan"),
      ],
    },
    {
      id: "service-satisfaction",
      prompt: "Seberapa puas Anda terhadap proses layanan yang diterima?",
      domain: "personal",
      options: [
        { ...option("very-satisfied", "Sangat puas"), score: 4, outcomeCode: "service-strength" },
        { ...option("satisfied", "Puas"), score: 3, outcomeCode: "service-strength" },
        { ...option("less-satisfied", "Kurang puas"), score: 2, outcomeCode: "service-developing" },
        { ...option("not-satisfied", "Belum puas"), score: 1, outcomeCode: "service-follow-up" },
      ],
    },
    {
      id: "service-impact",
      prompt: "Setelah layanan, bagaimana perubahan yang Anda rasakan pada kebutuhan yang dibahas?",
      domain: "personal",
      options: [
        { ...option("much-improved", "Jauh membaik"), score: 4, outcomeCode: "service-strength" },
        { ...option("somewhat-improved", "Membaik"), score: 3, outcomeCode: "service-strength" },
        { ...option("unchanged", "Belum banyak berubah"), score: 2, outcomeCode: "service-developing" },
        { ...option("worsened", "Memburuk atau membutuhkan perhatian lanjut"), score: 1, outcomeCode: "service-follow-up" },
      ],
    },
    {
      id: "service-understanding",
      prompt: "Apakah langkah atau dukungan yang dibahas dalam layanan mudah Anda pahami?",
      domain: "learning",
      options: [
        { ...option("clear", "Jelas dan dapat saya lakukan"), score: 3, outcomeCode: "service-strength" },
        { ...option("mostly-clear", "Cukup jelas, masih ada yang perlu ditanyakan"), score: 2, outcomeCode: "service-developing" },
        { ...option("unclear", "Belum jelas dan perlu dijelaskan kembali"), score: 1, outcomeCode: "service-follow-up" },
      ],
    },
    {
      id: "service-next-step",
      prompt: "Apa tindak lanjut yang Anda perlukan sekarang?",
      domain: "social",
      options: [
        option("no-follow-up", "Belum memerlukan tindak lanjut"),
        option("check-in", "Pemeriksaan perkembangan singkat"),
        option("follow-up-session", "Sesi lanjutan dengan konselor"),
        option("guardian-consultation", "Pembicaraan lanjutan dengan wali melalui prosedur lembaga"),
      ],
    },
  ],
};

export function createCounselingAssessmentTemplate(id: string) {
  const source = id === CAREER_PLAN_TEMPLATE.id ? CAREER_PLAN_TEMPLATE
    : id === LAISSEG_FOLLOW_UP_TEMPLATE.id ? LAISSEG_FOLLOW_UP_TEMPLATE
      : null;
  if (!source) return null;
  return {
    ...source,
    questions: source.questions.map((question) => ({
      ...question,
      options: question.options.map((choice) => ({ ...choice })),
    })),
  };
}

export function listCounselingAssessmentTemplates() {
  return [CAREER_PLAN_TEMPLATE, LAISSEG_FOLLOW_UP_TEMPLATE].map(({ id, label }) => ({ id, label }));
}

export function hasUnconfiguredPmbChoices(questions: readonly CounselingAssessmentQuestion[]) {
  const requiredPrefixes: Record<string, string> = {
    "target-university": "ganti dengan universitas tujuan ",
    "target-study-program": "ganti dengan program studi/jurusan ",
  };
  return questions.some((question) => {
    const prefix = requiredPrefixes[question.id];
    return prefix !== undefined && question.options.some((choice) => choice.label.trim().toLowerCase().startsWith(prefix));
  });
}
