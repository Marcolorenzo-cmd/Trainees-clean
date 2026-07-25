export type CheckKind = "done" | "loginlogout" | "tu1tu2";

export interface Task {
  index: number;
  title: string;
  link: string;
  kind: CheckKind;
  upload?: boolean;
}

const L = (slug: string) =>
  `https://docs.google.com/document/d/1ubI-7CDBPXjKZt8YGcotpcv9i7IIoMlKXHP6cWr15yU/edit?tab=t.${slug}`;

// ---------- TASKS ----------
// All tasks use kind "done" (single combined checkbox). Login / Logout are
// two separate tasks, not the old combined "loginlogout" kind.

const BASE: Task[] = [
  { index: 1, title: "Ice for chat on moderation", link: L("3vrbm54oqpmc"), kind: "done" },
  { index: 2, title: "Ice for mail on moderation", link: L("fln15bld9h79"), kind: "done" },
  { index: 3, title: "Launch Ice breaker (Login)", link: L("jqx4nnxy01hr"), kind: "done" },
  { index: 4, title: "Launch Ice breaker (Logout)", link: L("jqx4nnxy01hr"), kind: "done" },
  { index: 5, title: "Newsfeed on moderation", link: L("95edltr686h"), kind: "done", upload: true },
  { index: 6, title: "Newsfeed posted", link: L("qb10ljslp8e"), kind: "done", upload: true },
  { index: 7, title: "Tab no answer (empty)", link: L("ed11l9gdvhtt"), kind: "done" },
];

const D2_EXTRA: Task[] = [
  { index: 8, title: "Sent message to all RUs online", link: L("2cnvk1v3v3jv"), kind: "done" },
  { index: 9, title: "Sent message to all RUs who are in offline ( taking into account the limits)", link: L("atg4ggux1av8"), kind: "done" },
  { index: 10, title: "Follow up while RU is online (if RU has not responded to the previous message)", link: L("2cnvk1v3v3jv"), kind: "done" },
  { index: 11, title: "Send 1 mail to all RU with 2 mail available (each mail must contain 5 photos)", link: L("gkuemoykn2s7"), kind: "done" },
  { index: 12, title: "Address by name/attention to RU profile", link: L("ctwmo3bgtvzj"), kind: "done" },
];

const D3_EXTRA: Task[] = [
  { index: 8, title: "Sent message to all RUs online", link: L("2cnvk1v3v3jv"), kind: "done" },
  { index: 9, title: "Sent message to all RUs who are in offline ( taking into account the limits)", link: L("atg4ggux1av8"), kind: "done" },
  { index: 10, title: "Follow up while RU is online (if RU has not responded to the previous message)", link: L("2cnvk1v3v3jv"), kind: "done" },
  { index: 11, title: "Sent 3 mails (each mail must contain 5 photos)", link: L("gkuemoykn2s7"), kind: "done" },
  { index: 12, title: "Sent TU's photo", link: L("hy7gvau1cso"), kind: "done", upload: true },
  { index: 13, title: "Asked RU for his photo", link: L("hy7gvau1cso"), kind: "done" },
  { index: 14, title: "PM support sex chatting", link: L("1q7fg4txlkwl"), kind: "done" },
  { index: 15, title: "PM asked about next communication", link: L("xxajtokdo0t6"), kind: "done" },
];

const D4_EXTRA: Task[] = [
  { index: 8, title: "Sent message to all RUs online", link: L("2cnvk1v3v3jv"), kind: "done" },
  { index: 9, title: "Sent message to all RUs who are in offline ( taking into account the limits)", link: L("atg4ggux1av8"), kind: "done" },
  { index: 10, title: "Follow up while RU is online (if RU has not responded to the previous message)", link: L("2cnvk1v3v3jv"), kind: "done" },
  { index: 11, title: "Send mail to All RU with 2 mail available (each mail must contain 5 photos)", link: L("gkuemoykn2s7"), kind: "done" },
  { index: 12, title: "Good respond on objection", link: L("r018xd9owedv"), kind: "done" },
  { index: 13, title: "Sent 3 EP", link: L("d9bglmczjysw"), kind: "done", upload: true },
  { index: 14, title: "Suggested their own topic", link: L("mns399k9o8x8"), kind: "done" },
  { index: 15, title: "PM asked about next communication", link: L("xxajtokdo0t6"), kind: "done" },
];

const D5_EXTRA: Task[] = [
  { index: 8, title: "Sent message to all RUs online", link: L("2cnvk1v3v3jv"), kind: "done" },
  { index: 9, title: "Sent message to all RUs who are in offline ( taking into account the limits)", link: L("atg4ggux1av8"), kind: "done" },
  { index: 10, title: "Follow up while RU is online (if RU has not responded to the previous message)", link: L("2cnvk1v3v3jv"), kind: "done" },
  { index: 11, title: "Sent 3 mails (each mail must contain 5 photos)", link: L("gkuemoykn2s7"), kind: "done" },
  { index: 12, title: "PM asked for VG", link: L("udqm4azcl7h5"), kind: "done", upload: true },
  { index: 13, title: "Sent 2 EP", link: L("d9bglmczjysw"), kind: "done", upload: true },
  { index: 14, title: "Suggested their own topic", link: L("mns399k9o8x8"), kind: "done" },
  { index: 15, title: "PM asked about next communication", link: L("xxajtokdo0t6"), kind: "done" },
];

// Day 6 = two newsfeed upload tasks only. Same titles the CSV/Reports use
// so trainee panel ↔ evaluation popup ↔ Evaluation Result ↔ Reports all agree.
const D6: Task[] = [
  { index: 1, title: "Ice for chat on moderation", link: L("3vrbm54oqpmc"), kind: "done" },
  { index: 2, title: "Ice for mail on moderation", link: L("fln15bld9h79"), kind: "done" },
  { index: 3, title: "Launch Ice breaker (Login)", link: L("jqx4nnxy01hr"), kind: "done" },
  { index: 4, title: "Launch Ice breaker (Logout)", link: L("jqx4nnxy01hr"), kind: "done" },
  { index: 5, title: "Newsfeed on moderation", link: L("95edltr686h"), kind: "done", upload: true },
  { index: 6, title: "Newsfeed posted", link: L("qb10ljslp8e"), kind: "done", upload: true },
];

export function tasksForDay(day: number): Task[] {
  const ov = _taskOverrides[day];
  if (ov && ov.length) {
    return ov.map((t, i) => ({
      index: i + 1,
      title: t.title,
      link: t.link || "",
      kind: t.kind || "done",
      upload: !!t.upload,
    }));
  }
  return defaultTasksForDay(day);
}

function defaultTasksForDay(day: number): Task[] {
  if (day === 1) return BASE;
  if (day === 2) return [...BASE, ...D2_EXTRA];
  if (day === 3) return [...BASE, ...D3_EXTRA];
  if (day === 4) return [...BASE, ...D4_EXTRA];
  if (day === 5) return [...BASE, ...D5_EXTRA];
  if (day === 6) return D6;
  return [];
}

// ---------- Runtime overrides (managed via the Admin "Manage" tab) ----------
// These are mutated by `applyTaskOverrides` etc. so the rest of the app sees
// the latest values without changing the sync API.

export type TaskOverride = {
  title: string;
  link?: string;
  instruction?: string;
  kind?: CheckKind;
  upload?: boolean;
};

let _taskOverrides: Record<number, TaskOverride[]> = {};
let _correctionOverrides: Record<number, string[]> = {};
let _instructionOverrides: Record<string, string> = {};
let _overrideTaskInstructions: Record<number, Record<string, string>> = {};
const _listeners = new Set<() => void>();

function notify() { _listeners.forEach((fn) => fn()); }

export function subscribeOverrides(fn: () => void): () => void {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

export function applyTaskOverrides(o: Record<number, TaskOverride[]>) {
  _taskOverrides = o || {};
  _overrideTaskInstructions = {};
  for (const [day, list] of Object.entries(_taskOverrides)) {
    const m: Record<string, string> = {};
    for (const t of list) {
      if (t.instruction !== undefined) m[t.title] = t.instruction;
    }
    _overrideTaskInstructions[Number(day)] = m;
  }
  notify();
}
export function applyCorrectionOverrides(o: Record<number, string[]>) {
  _correctionOverrides = o || {};
  notify();
}
export function applyInstructionOverrides(o: Record<string, string>) {
  _instructionOverrides = o || {};
  notify();
}

export function getTaskOverrides() { return _taskOverrides; }
export function getCorrectionOverrides() { return _correctionOverrides; }
export function getInstructionOverrides() { return _instructionOverrides; }

export function getDefaultTasksForDay(day: number): Task[] { return defaultTasksForDay(day); }

// One column per task — single combined checkbox model.
export function expandTaskColumns(t: Task): string[] {
  return [t.title];
}

// Columns to EXCLUDE from the score export / evaluation score table.
export const EXCLUDED_SCORE_COLUMNS = new Set<string>([
  "Launch Ice breaker (Login)",
  "Launch Ice breaker (Logout)",
]);

// ---------- CORRECTIONS ----------
// "Auto" corrections mirror checklist items: prefix "Did not do ".
// They are checked by default in the Evaluate modal UNLESS the matching
// task is verified (then they auto-uncheck).
//
// "Manual" corrections are only marked by the coach.

export const AUTO_CORRECTION_PREFIX = "Did not do ";

// Tasks (titles) that participate in auto-corrections (per the user's spec).
const AUTO_TASK_TITLES = [
  "Ice for chat on moderation",
  "Ice for mail on moderation",
  "Launch Ice breaker (Login)",
  "Launch Ice breaker (Logout)",
  "Newsfeed on moderation",
  "Newsfeed posted",
  "Tab no answer (empty)",
  "Sent message to all RUs online",
  "Sent message to all RUs who are in offline ( taking into account the limits)",
  "Follow up while RU is online (if RU has not responded to the previous message)",
  "Sent 3 mails (each mail must contain 5 photos)",
];

const MANUAL_CORRECTIONS = [
  "Did not send a Mail Reminder",
  "Copy pasting a Mail Letter is a violation",
  "Did not meet Mail Requirements (5-7 sentences+2 questions+5photos)",
  "Bad response to Objection / did not handle well / Avoided",
  "Did not send an E-POST even if it is available.",
  "Did not send an E-POST Reminder",
  "Did not suggest own topic",
  "Did not bid good bye to ALL responsive RUs",
  "Did not ask for VG, Did not send one, and did not talk about it",
  "LATE REPLIES / Messages were not answered within 5 minutes",
  "Short Messages / should not be too short or boring / GENERIC",
  "There should be an open-ended question in every message",
  "Spamming / Bombarding / wasting chat limits",
  "Copy pasting chats / Sending the same message is a violation",
  "Sending OBVIOUS AI-GENERATED messages/letters",
  "Sending Explicit photos in Chat is not allowed",
  "Sending Multiple Photos in CHAT is not allowed",
  "Initiating sex chat first is a violation, wait for them to initiate it first.",
  "mentioning any social media names is a violation YOU ARE UNDER OBSERVATION!!!",
];

// Build the full corrections list for a day:
// - auto (only for tasks that EXIST on that day) + manual (always present)
export function correctionsForDay(day: number): string[] {
  const ov = _correctionOverrides[day];
  if (ov && ov.length) return ov;
  return defaultCorrectionsForDay(day);
}

export function defaultCorrectionsForDay(day: number): string[] {
  const dayTitles = new Set(tasksForDay(day).map((t) => t.title));
  const auto = AUTO_TASK_TITLES
    .filter((t) => dayTitles.has(t))
    .map((t) => `${AUTO_CORRECTION_PREFIX}${t}`);
  return [...auto, ...MANUAL_CORRECTIONS];
}

// Map a correction string to the task title it auto-mirrors (or null).
export function autoCorrectionTask(correction: string): string | null {
  if (!correction.startsWith(AUTO_CORRECTION_PREFIX)) return null;
  return correction.slice(AUTO_CORRECTION_PREFIX.length);
}

export const COUNTRIES = [
  { code: "PH", name: "Philippines", flag: "🇵🇭", tz: "Asia/Manila", tzLabel: "UTC+8", openHour: 16, openMin: 30 },
  { code: "NG", name: "Nigeria", flag: "🇳🇬", tz: "Africa/Lagos", tzLabel: "UTC+1", openHour: 9, openMin: 30 },
  { code: "US", name: "United States", flag: "🇺🇸", tz: "America/New_York", tzLabel: "Multiple time zones", openHour: 9, openMin: 30 },
  { code: "GB", name: "United Kingdom", flag: "🇬🇧", tz: "Europe/London", tzLabel: "UTC+0 / UTC+1 DST", openHour: 9, openMin: 30 },
  { code: "IN", name: "India", flag: "🇮🇳", tz: "Asia/Kolkata", tzLabel: "UTC+5:30", openHour: 9, openMin: 30 },
  { code: "UA", name: "Ukraine", flag: "🇺🇦", tz: "Europe/Kyiv", tzLabel: "UTC+2 / UTC+3 DST", openHour: 9, openMin: 30 },
  { code: "SA", name: "Saudi Arabia", flag: "🇸🇦", tz: "Asia/Riyadh", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "AE", name: "United Arab Emirates", flag: "🇦🇪", tz: "Asia/Dubai", tzLabel: "UTC+4", openHour: 9, openMin: 0 },
  { code: "QA", name: "Qatar", flag: "🇶🇦", tz: "Asia/Qatar", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "KW", name: "Kuwait", flag: "🇰🇼", tz: "Asia/Kuwait", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "BH", name: "Bahrain", flag: "🇧🇭", tz: "Asia/Bahrain", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "OM", name: "Oman", flag: "🇴🇲", tz: "Asia/Muscat", tzLabel: "UTC+4", openHour: 9, openMin: 0 },
  { code: "JO", name: "Jordan", flag: "🇯🇴", tz: "Asia/Amman", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "LB", name: "Lebanon", flag: "🇱🇧", tz: "Asia/Beirut", tzLabel: "UTC+2 / UTC+3 DST", openHour: 9, openMin: 0 },
  { code: "IL", name: "Israel", flag: "🇮🇱", tz: "Asia/Jerusalem", tzLabel: "UTC+2 / UTC+3 DST", openHour: 9, openMin: 0 },
  { code: "TR", name: "Turkey", flag: "🇹🇷", tz: "Europe/Istanbul", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "EG", name: "Egypt", flag: "🇪🇬", tz: "Africa/Cairo", tzLabel: "UTC+2", openHour: 9, openMin: 0 },
  { code: "ZA", name: "South Africa", flag: "🇿🇦", tz: "Africa/Johannesburg", tzLabel: "UTC+2", openHour: 9, openMin: 0 },
  { code: "KE", name: "Kenya", flag: "🇰🇪", tz: "Africa/Nairobi", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "GH", name: "Ghana", flag: "🇬🇭", tz: "Africa/Accra", tzLabel: "UTC+0", openHour: 9, openMin: 0 },
  { code: "MA", name: "Morocco", flag: "🇲🇦", tz: "Africa/Casablanca", tzLabel: "UTC+1", openHour: 9, openMin: 0 },
  { code: "DZ", name: "Algeria", flag: "🇩🇿", tz: "Africa/Algiers", tzLabel: "UTC+1", openHour: 9, openMin: 0 },
  { code: "TN", name: "Tunisia", flag: "🇹🇳", tz: "Africa/Tunis", tzLabel: "UTC+1", openHour: 9, openMin: 0 },
  { code: "ET", name: "Ethiopia", flag: "🇪🇹", tz: "Africa/Addis_Ababa", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "UG", name: "Uganda", flag: "🇺🇬", tz: "Africa/Kampala", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "TZ", name: "Tanzania", flag: "🇹🇿", tz: "Africa/Dar_es_Salaam", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "RW", name: "Rwanda", flag: "🇷🇼", tz: "Africa/Kigali", tzLabel: "UTC+2", openHour: 9, openMin: 0 },
  { code: "SN", name: "Senegal", flag: "🇸🇳", tz: "Africa/Dakar", tzLabel: "UTC+0", openHour: 9, openMin: 0 },
  { code: "CI", name: "Côte d'Ivoire", flag: "🇨🇮", tz: "Africa/Abidjan", tzLabel: "UTC+0", openHour: 9, openMin: 0 },
  { code: "CM", name: "Cameroon", flag: "🇨🇲", tz: "Africa/Douala", tzLabel: "UTC+1", openHour: 9, openMin: 0 },
  { code: "CA", name: "Canada", flag: "🇨🇦", tz: "America/Toronto", tzLabel: "Multiple time zones", openHour: 9, openMin: 0 },
  { code: "MX", name: "Mexico", flag: "🇲🇽", tz: "America/Mexico_City", tzLabel: "UTC-6", openHour: 9, openMin: 0 },
  { code: "BR", name: "Brazil", flag: "🇧🇷", tz: "America/Sao_Paulo", tzLabel: "UTC-3", openHour: 9, openMin: 0 },
  { code: "AR", name: "Argentina", flag: "🇦🇷", tz: "America/Argentina/Buenos_Aires", tzLabel: "UTC-3", openHour: 9, openMin: 0 },
  { code: "CL", name: "Chile", flag: "🇨🇱", tz: "America/Santiago", tzLabel: "UTC-4 / UTC-3 DST", openHour: 9, openMin: 0 },
  { code: "CO", name: "Colombia", flag: "🇨🇴", tz: "America/Bogota", tzLabel: "UTC-5", openHour: 9, openMin: 0 },
  { code: "PE", name: "Peru", flag: "🇵🇪", tz: "America/Lima", tzLabel: "UTC-5", openHour: 9, openMin: 0 },
  { code: "VE", name: "Venezuela", flag: "🇻🇪", tz: "America/Caracas", tzLabel: "UTC-4", openHour: 9, openMin: 0 },
  { code: "EC", name: "Ecuador", flag: "🇪🇨", tz: "America/Guayaquil", tzLabel: "UTC-5", openHour: 9, openMin: 0 },
  { code: "UY", name: "Uruguay", flag: "🇺🇾", tz: "America/Montevideo", tzLabel: "UTC-3", openHour: 9, openMin: 0 },
  { code: "PY", name: "Paraguay", flag: "🇵🇾", tz: "America/Asuncion", tzLabel: "UTC-4 / UTC-3 DST", openHour: 9, openMin: 0 },
  { code: "BO", name: "Bolivia", flag: "🇧🇴", tz: "America/La_Paz", tzLabel: "UTC-4", openHour: 9, openMin: 0 },
  { code: "DO", name: "Dominican Republic", flag: "🇩🇴", tz: "America/Santo_Domingo", tzLabel: "UTC-4", openHour: 9, openMin: 0 },
  { code: "PR", name: "Puerto Rico", flag: "🇵🇷", tz: "America/Puerto_Rico", tzLabel: "UTC-4", openHour: 9, openMin: 0 },
  { code: "JM", name: "Jamaica", flag: "🇯🇲", tz: "America/Jamaica", tzLabel: "UTC-5", openHour: 9, openMin: 0 },
  { code: "TT", name: "Trinidad and Tobago", flag: "🇹🇹", tz: "America/Port_of_Spain", tzLabel: "UTC-4", openHour: 9, openMin: 0 },
  { code: "DE", name: "Germany", flag: "🇩🇪", tz: "Europe/Berlin", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "FR", name: "France", flag: "🇫🇷", tz: "Europe/Paris", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "ES", name: "Spain", flag: "🇪🇸", tz: "Europe/Madrid", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "PT", name: "Portugal", flag: "🇵🇹", tz: "Europe/Lisbon", tzLabel: "UTC+0 / UTC+1 DST", openHour: 9, openMin: 0 },
  { code: "IT", name: "Italy", flag: "🇮🇹", tz: "Europe/Rome", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "NL", name: "Netherlands", flag: "🇳🇱", tz: "Europe/Amsterdam", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "BE", name: "Belgium", flag: "🇧🇪", tz: "Europe/Brussels", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "CH", name: "Switzerland", flag: "🇨🇭", tz: "Europe/Zurich", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "AT", name: "Austria", flag: "🇦🇹", tz: "Europe/Vienna", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "SE", name: "Sweden", flag: "🇸🇪", tz: "Europe/Stockholm", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "NO", name: "Norway", flag: "🇳🇴", tz: "Europe/Oslo", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "DK", name: "Denmark", flag: "🇩🇰", tz: "Europe/Copenhagen", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "FI", name: "Finland", flag: "🇫🇮", tz: "Europe/Helsinki", tzLabel: "UTC+2 / UTC+3 DST", openHour: 9, openMin: 0 },
  { code: "IE", name: "Ireland", flag: "🇮🇪", tz: "Europe/Dublin", tzLabel: "UTC+0 / UTC+1 DST", openHour: 9, openMin: 0 },
  { code: "PL", name: "Poland", flag: "🇵🇱", tz: "Europe/Warsaw", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "CZ", name: "Czechia", flag: "🇨🇿", tz: "Europe/Prague", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "SK", name: "Slovakia", flag: "🇸🇰", tz: "Europe/Bratislava", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "HU", name: "Hungary", flag: "🇭🇺", tz: "Europe/Budapest", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "RO", name: "Romania", flag: "🇷🇴", tz: "Europe/Bucharest", tzLabel: "UTC+2 / UTC+3 DST", openHour: 9, openMin: 0 },
  { code: "BG", name: "Bulgaria", flag: "🇧🇬", tz: "Europe/Sofia", tzLabel: "UTC+2 / UTC+3 DST", openHour: 9, openMin: 0 },
  { code: "GR", name: "Greece", flag: "🇬🇷", tz: "Europe/Athens", tzLabel: "UTC+2 / UTC+3 DST", openHour: 9, openMin: 0 },
  { code: "HR", name: "Croatia", flag: "🇭🇷", tz: "Europe/Zagreb", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "RS", name: "Serbia", flag: "🇷🇸", tz: "Europe/Belgrade", tzLabel: "UTC+1 / UTC+2 DST", openHour: 9, openMin: 0 },
  { code: "RU", name: "Russia", flag: "🇷🇺", tz: "Europe/Moscow", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "BY", name: "Belarus", flag: "🇧🇾", tz: "Europe/Minsk", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "KZ", name: "Kazakhstan", flag: "🇰🇿", tz: "Asia/Almaty", tzLabel: "UTC+6", openHour: 9, openMin: 0 },
  { code: "UZ", name: "Uzbekistan", flag: "🇺🇿", tz: "Asia/Tashkent", tzLabel: "UTC+5", openHour: 9, openMin: 0 },
  { code: "AZ", name: "Azerbaijan", flag: "🇦🇿", tz: "Asia/Baku", tzLabel: "UTC+4", openHour: 9, openMin: 0 },
  { code: "GE", name: "Georgia", flag: "🇬🇪", tz: "Asia/Tbilisi", tzLabel: "UTC+4", openHour: 9, openMin: 0 },
  { code: "AM", name: "Armenia", flag: "🇦🇲", tz: "Asia/Yerevan", tzLabel: "UTC+4", openHour: 9, openMin: 0 },
  { code: "IR", name: "Iran", flag: "🇮🇷", tz: "Asia/Tehran", tzLabel: "UTC+3:30", openHour: 9, openMin: 0 },
  { code: "IQ", name: "Iraq", flag: "🇮🇶", tz: "Asia/Baghdad", tzLabel: "UTC+3", openHour: 9, openMin: 0 },
  { code: "PK", name: "Pakistan", flag: "🇵🇰", tz: "Asia/Karachi", tzLabel: "UTC+5", openHour: 9, openMin: 0 },
  { code: "BD", name: "Bangladesh", flag: "🇧🇩", tz: "Asia/Dhaka", tzLabel: "UTC+6", openHour: 9, openMin: 0 },
  { code: "LK", name: "Sri Lanka", flag: "🇱🇰", tz: "Asia/Colombo", tzLabel: "UTC+5:30", openHour: 9, openMin: 0 },
  { code: "NP", name: "Nepal", flag: "🇳🇵", tz: "Asia/Kathmandu", tzLabel: "UTC+5:45", openHour: 9, openMin: 0 },
  { code: "CN", name: "China", flag: "🇨🇳", tz: "Asia/Shanghai", tzLabel: "UTC+8", openHour: 9, openMin: 0 },
  { code: "HK", name: "Hong Kong", flag: "🇭🇰", tz: "Asia/Hong_Kong", tzLabel: "UTC+8", openHour: 9, openMin: 0 },
  { code: "TW", name: "Taiwan", flag: "🇹🇼", tz: "Asia/Taipei", tzLabel: "UTC+8", openHour: 9, openMin: 0 },
  { code: "JP", name: "Japan", flag: "🇯🇵", tz: "Asia/Tokyo", tzLabel: "UTC+9", openHour: 9, openMin: 0 },
  { code: "KR", name: "South Korea", flag: "🇰🇷", tz: "Asia/Seoul", tzLabel: "UTC+9", openHour: 9, openMin: 0 },
  { code: "SG", name: "Singapore", flag: "🇸🇬", tz: "Asia/Singapore", tzLabel: "UTC+8", openHour: 9, openMin: 0 },
  { code: "MY", name: "Malaysia", flag: "🇲🇾", tz: "Asia/Kuala_Lumpur", tzLabel: "UTC+8", openHour: 9, openMin: 0 },
  { code: "ID", name: "Indonesia", flag: "🇮🇩", tz: "Asia/Jakarta", tzLabel: "UTC+7", openHour: 9, openMin: 0 },
  { code: "TH", name: "Thailand", flag: "🇹🇭", tz: "Asia/Bangkok", tzLabel: "UTC+7", openHour: 9, openMin: 0 },
  { code: "VN", name: "Vietnam", flag: "🇻🇳", tz: "Asia/Ho_Chi_Minh", tzLabel: "UTC+7", openHour: 9, openMin: 0 },
  { code: "MM", name: "Myanmar", flag: "🇲🇲", tz: "Asia/Yangon", tzLabel: "UTC+6:30", openHour: 9, openMin: 0 },
  { code: "KH", name: "Cambodia", flag: "🇰🇭", tz: "Asia/Phnom_Penh", tzLabel: "UTC+7", openHour: 9, openMin: 0 },
  { code: "LA", name: "Laos", flag: "🇱🇦", tz: "Asia/Vientiane", tzLabel: "UTC+7", openHour: 9, openMin: 0 },
  { code: "AU", name: "Australia", flag: "🇦🇺", tz: "Australia/Sydney", tzLabel: "UTC+10 / UTC+11 DST", openHour: 9, openMin: 0 },
  { code: "NZ", name: "New Zealand", flag: "🇳🇿", tz: "Pacific/Auckland", tzLabel: "UTC+12 / UTC+13 DST", openHour: 9, openMin: 0 },
  { code: "FJ", name: "Fiji", flag: "🇫🇯", tz: "Pacific/Fiji", tzLabel: "UTC+12", openHour: 9, openMin: 0 },
  { code: "PG", name: "Papua New Guinea", flag: "🇵🇬", tz: "Pacific/Port_Moresby", tzLabel: "UTC+10", openHour: 9, openMin: 0 },
];

export function countryByCode(code: string | null | undefined) {
  return COUNTRIES.find((c) => c.code === code);
}

// ---------- Trainee-facing task instructions ----------
// Shown ONLY on the trainee dashboard, under each task title.
// Keys are task titles (matched exactly across days).
export const TASK_INSTRUCTIONS: Record<string, string> = {
  "Ice for chat on moderation":
    "Create an Icebreaker for chat, use your TU persona, like as if you are talking to them. Choose the right mood before sending for moderation. 1-3 sentences + a provocative question.",
  "Ice for mail on moderation":
    "Create an Icebreaker for mail, use your TU persona, like as if you are talking to them. Choose the right mood before sending for moderation. 1-3 sentences + a provocative question.",
  "Launch Ice breaker (Login)":
    "Launch both chat and mail icebreaker once you logged in.",
  "Launch Ice breaker (Logout)":
    "Launch both chat and mail icebreaker again before you log out at the end of shift only — no need to launch during lunch log out.",
  "Newsfeed on moderation":
    "Upload 1-2 photos only, add a caption that tells something about the photo attached. No explicit photo, do not exceed 2 photos. Take a screenshot first before clicking 'send for moderation'.",
  "Newsfeed posted":
    "Go to approved tab only, publish 1 newsfeed. Publish anything available even if it is not your work. Click the publish button first before taking a screenshot — make the button disappear first.",
  "Tab no answer (empty)":
    "Answer all messages you see in the no answer tab, even if the message was sent before you handled the account. Continue doing this until your log out — you'll receive more messages today.",
  "Sent message to all RUs online":
    "Send 1 message to all online RUs that have 2+ chat limit. Check RU's photo and profile description and look for an interesting topic; if none, tell a story about you and ask a provocative question.",
  "Sent message to all RUs who are in offline ( taking into account the limits)":
    "Send 1 message to offline RUs that have 2+ chat limit. If there is a recent conversation (this week) you can still follow up about it; if none, introduce yourself in a provocative way or use the RU's profile.",
  "Follow up while RU is online (if RU has not responded to the previous message)":
    "Check online RUs again — if they have 2+ chat limit, try to provoke them to communicate again. Send a second message connected to your last message or give a new provocative topic and question.",
  "Send 1 mail to all RU with 2 mail available (each mail must contain 5 photos)":
    "Go through each conversation and check if they have 2 mail limits. Click the mail icon (envelope) and send them 5 photos with a letter about the photo and your provocative question for them. You can also connect your letter to the chat conversation.",
  "Send mail to All RU with 2 mail available (each mail must contain 5 photos)":
    "Go through each conversation and check if they have 2 mail limits. Click the mail icon (envelope) and send them 5 photos with a letter about the photo and your provocative question for them. You can also connect your letter to the chat conversation.",
  "Sent 3 mails (each mail must contain 5 photos)":
    "Go through each conversation and check if they have 2 mail limits. Click the mail icon and send 5 photos with a letter about the photo and a provocative question. You can connect your letter to the chat conversation.",
  "Address by name/attention to RU profile":
    "Mention the RU's name from time to time but not always (it may seem weird). Greet the RU's name in mail, and always look at the RU's profile to find something as a topic.",
  "Sent TU's photo":
    "Send 1 normal photo to your RU and a follow-up message after it. Tell a story about the photo, make it a topic and ask a provocative question. Send to your responsive RUs. (Multiple/explicit photos are not allowed.)",
  "Asked RU for his photo":
    "After sending 1 normal photo, ask the RU for his photo — any photo: selfie, place, house, things, hobbies, pet, etc.",
  "PM support sex chatting":
    "When the RU initiates sexting, do not decline — join him, be flirty but do NOT use vulgar words; be creative (e.g. Dick=banana, Pussy=flower). We never initiate sexting — wait for them. Send a photo to keep them engaged and be flirty.",
  "PM asked about next communication":
    "Only bid goodbye to responsive RUs (no need on others). Always state the reason and ask about the next communication — be detailed and specific.",
  "Good respond on objection":
    "When the RU asks a tricky question, answer politely and in detail; do not argue back. Remember the rules: don't exchange contacts, decline meeting requests, don't mention social media names, the site is free for girls, you don't earn or spend money on the site, reassure you have no reason to scam and that you are a real person.",
  "Sent 3 EP":
    "Prioritize sending E-POST to responsive RUs; if not available, find someone from other online RUs; offline RUs last. Send to 3 RUs (only if possible). E-post = 4 photos and/or 1 video only, with a 200-300 character letter connected to photos or chat conversation.",
  "Sent 2 EP":
    "Prioritize sending E-POST to responsive RUs; if not available, other online RUs; offline RUs last. Send to 2 RUs (only if possible). E-post = 4 photos and/or 1 video only, with a 200-300 character letter connected to photos and conversation, or another topic to discuss.",
  "Suggested their own topic":
    "Be the initiator of conversation; don't ask the RU what he wants to talk about. Give your own topic — use your TU persona, the RU's profile, life experiences, current events (avoid political/controversial topics).",
  "PM asked for VG":
    "Send a virtual gift first if available; if not, build a communication where gift items can be included. Tell a story about the item, add an emoji, send a sticker and a follow-up message. Wait for their reaction first before asking politely — never ask directly without a good reason and proper communication.",
};

export function instructionsForTitle(title: string): string | undefined {
  if (_instructionOverrides[title] !== undefined) return _instructionOverrides[title];
  // Per-day inline instructions (from task overrides) take precedence over defaults.
  for (const map of Object.values(_overrideTaskInstructions)) {
    if (map[title] !== undefined) return map[title];
  }
  return TASK_INSTRUCTIONS[title];
}
