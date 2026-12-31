import assert from "node:assert/strict";
import { boardingGateCsvTemplate, parseBoardingGateCsvText } from "../src/utils/boardingGateCsv";

const parsed = parseBoardingGateCsvText(boardingGateCsvTemplate());
assert.equal(parsed.length, 1);
assert.deepEqual(parsed[0], {
  eventId: "SCAN-0001", studentCode: "2027000001", direction: "entry", occurredAt: "2027-01-10T08:15:00+07:00",
});

assert.equal(parseBoardingGateCsvText(
  "event_id;student_nis;direction;occurred_at\r\n\"SCAN;0002\";2027000002;exit;2027-01-10T09:30:00+07:00\r\n",
)[0].eventId, "SCAN;0002", "quoted separators and semicolon-delimited exports are supported");
assert.throws(() => parseBoardingGateCsvText(
  "event_id,student_nis,direction,occurred_at\nA,1,entry,2027-02-30T08:00:00+07:00\n",
), /Waktu scan pada baris 2/);
assert.throws(() => parseBoardingGateCsvText(
  "event_id,student_nis,direction,occurred_at\nA,1,entry,2027-01-10T08:00:00\n",
), /zona waktu/);
assert.throws(() => parseBoardingGateCsvText(
  "event_id,student_nis,direction,occurred_at\nA,1,entry,2027-01-10T08:00:00+07:00\nA,1,exit,2027-01-10T09:00:00+07:00\n",
), /ganda/);
assert.throws(() => parseBoardingGateCsvText(
  "event_id,student_nis,direction,occurred_at\n\"A,1,entry,2027-01-10T08:00:00+07:00\n",
), /belum ditutup/);

console.log("Boarding gate CSV template, strict timestamp, delimiter, quote, and duplicate checks passed.");
