export type BoardingGateCsvRow = {
  eventId: string;
  studentCode: string;
  direction: "entry" | "exit";
  occurredAt: string;
};

const MAX_CSV_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 1000;
const HEADERS = ["event_id", "student_nis", "direction", "occurred_at"];
const TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function parseRecords(text: string, delimiter: "," | ";") {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  let closedQuote = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') { cell += '"'; index += 1; }
        else { quoted = false; closedQuote = true; }
      } else cell += character;
      continue;
    }
    if (closedQuote && character !== delimiter && character !== "\r" && character !== "\n") {
      throw new Error("Format CSV tidak valid setelah tanda kutip.");
    }
    if (character === '"') {
      if (cell.length || closedQuote) throw new Error("Format CSV memiliki tanda kutip yang tidak valid.");
      quoted = true;
    } else if (character === delimiter) {
      if (record.length >= 3) throw new Error("Template CSV harus memiliki tepat empat kolom.");
      record.push(cell.trim()); cell = ""; closedQuote = false;
    } else if (character === "\r" || character === "\n") {
      record.push(cell.trim());
      if (record.some((value) => value.length)) records.push(record);
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      record = []; cell = ""; closedQuote = false;
    } else cell += character;
  }
  if (quoted) throw new Error("Format CSV memiliki tanda kutip yang belum ditutup.");
  record.push(cell.trim());
  if (record.some((value) => value.length)) records.push(record);
  return records;
}

function validTimestamp(value: string) {
  const match = TIME_PATTERN.exec(value);
  if (!match) return false;
  const [, y, m, d, h, min, sec] = match;
  const offset = /([+-])(\d{2}):(\d{2})$/.exec(value);
  if (offset && (Number(offset[2]) > 14 || Number(offset[3]) > 59
    || (Number(offset[2]) === 14 && Number(offset[3]) !== 0))) return false;
  const year = Number(y), month = Number(m), day = Number(d);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day
    || Number(h) > 23 || Number(min) > 59 || Number(sec) > 59) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && Number.isFinite(new Date(timestamp).getTime());
}

export function parseBoardingGateCsvText(input: string): BoardingGateCsvRow[] {
  if (typeof input !== "string" || !input.trim()) throw new Error("Berkas CSV kosong.");
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delimiter = firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const records = parseRecords(text, delimiter);
  if (!records.length || records[0].map((cell) => cell.trim().toLocaleLowerCase("en-US")).join("|") !== HEADERS.join("|")) {
    throw new Error("Kolom CSV harus berurutan: event_id, student_nis, direction, occurred_at.");
  }
  if (records.length - 1 > MAX_ROWS) throw new Error("Impor log gerbang dibatasi maksimal 1.000 baris per berkas.");
  const ids = new Set<string>();
  return records.slice(1).map((cells, index) => {
    const line = index + 2;
    if (cells.length !== HEADERS.length) throw new Error(`Baris ${line} harus memiliki tepat empat kolom.`);
    const [eventId, studentCode, rawDirection, occurredAt] = cells;
    if (!eventId || eventId.length > 180 || /[\u0000-\u001f\u007f]/.test(eventId)) throw new Error(`ID peristiwa pada baris ${line} tidak valid.`);
    if (ids.has(eventId)) throw new Error(`ID peristiwa ganda pada baris ${line}.`);
    ids.add(eventId);
    if (!studentCode || studentCode.length > 80 || /[\u0000-\u001f\u007f]/.test(studentCode)) throw new Error(`NIS pada baris ${line} tidak valid.`);
    const direction = rawDirection.toLowerCase();
    if (direction !== "entry" && direction !== "exit") throw new Error(`Arah scan pada baris ${line} harus entry atau exit.`);
    if (!validTimestamp(occurredAt)) throw new Error(`Waktu scan pada baris ${line} harus ISO 8601 valid dengan zona waktu.`);
    return { eventId, studentCode, direction, occurredAt };
  });
}

export async function parseBoardingGateCsv(file: File): Promise<BoardingGateCsvRow[]> {
  if (!file.name.toLocaleLowerCase("id-ID").endsWith(".csv")) throw new Error("Pilih berkas CSV UTF-8.");
  if (file.size < 1 || file.size > MAX_CSV_BYTES) throw new Error("Ukuran berkas harus lebih kecil dari 2 MB.");
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); }
  catch { throw new Error("Berkas tidak dapat dibaca. Simpan sebagai CSV UTF-8 lalu coba kembali."); }
  return parseBoardingGateCsvText(text);
}

export function boardingGateCsvTemplate() {
  return [HEADERS.join(","), "SCAN-0001,2027000001,entry,2027-01-10T08:15:00+07:00", ""].join("\r\n");
}
