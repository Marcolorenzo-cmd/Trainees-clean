import { countryByCode } from "./tasks";
import { getCurrentSystemTime, localDateStringInTz } from "./time";
import { useTimeSim } from "@/stores/timeSim";

export type ScheduleConfig = {
  coach_country: string;       // e.g. "PH"
  trainee_country: string;     // e.g. "PH" (the synced admin_country also drives login gate)
  start_date: string | null;   // YYYY-MM-DD
  end_date: string | null;     // YYYY-MM-DD
  // "HH:MM" 24h local-to-each-country times.
  coach_times: Record<number, string>;   // { 1: "16:00", ... 6: "16:00" }
  trainee_times: Record<number, string>; // { 1: "09:00", ... 6: "09:00" }
  coach_days?: number;         // total coach days (default 6)
  trainee_days?: number;       // total trainee days (default 6)
};

export const DEFAULT_SCHEDULE: ScheduleConfig = {
  coach_country: "PH",
  trainee_country: "PH",
  start_date: null,
  end_date: null,
  coach_times: { 1: "08:00", 2: "08:00", 3: "08:00", 4: "08:00", 5: "08:00", 6: "08:00" },
  trainee_times: { 1: "09:00", 2: "09:00", 3: "09:00", 4: "08:00", 5: "08:00", 6: "08:00" },
  coach_days: 6,
  trainee_days: 6,
};

export function formatTime12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const ap = h >= 12 ? "pm" : "am";
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, "0")}${ap}`;
}

// Get current minutes-in-day in a given IANA timezone.
function nowMinutesInTz(tz: string): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(getCurrentSystemTime()).map((x) => [x.type, x.value]));
  const h = Number(p.hour === "24" ? "0" : p.hour);
  const m = Number(p.minute);
  return h * 60 + m;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Trainees' checklists unlock 1 HOUR after the trainee's scheduled start
 * time for the current day, in the trainee's country timezone.
 */
export function checklistUnlockedNow(
  schedule: ScheduleConfig | null,
  day: number,
  traineeCountryCode: string | null,
): boolean {
  if (!schedule) return true; // legacy / not configured → don't block
  const start = schedule.trainee_times?.[day];
  if (!start) return true;
  const c = traineeCountryCode ? countryByCode(traineeCountryCode) : null;
  const effectiveTz = (c?.tz) || (countryByCode(schedule.trainee_country)?.tz) || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const startMin = parseMinutes(start);
  const unlockMin = startMin + 60;
  // When the developer time simulator is on, its date/time is treated as
  // the trainee's LOCAL country time (matches isLoginAllowed + the panel's
  // own description), so we must NOT apply a timezone conversion.
  const sim = useTimeSim.getState();
  let cur: number;
  let today: string;
  if (sim.enabled && sim.date) {
    const [hh, mm] = (sim.time || "00:00").split(":").map(Number);
    cur = (hh || 0) * 60 + (mm || 0);
    today = sim.date;
  } else {
    cur = nowMinutesInTz(effectiveTz);
    today = localDateStringInTz(getCurrentSystemTime(), effectiveTz);
  }
  if (schedule.start_date && today < schedule.start_date) return false;
  return cur >= unlockMin;
}

/**
 * Logout-time window per training day. Day 1–3 → 15:20 local. Day 4–6 → 16:40 local.
 * A few specific "logout" checklist items only unlock at this local wall-clock
 * time so trainees can't tick them off too early.
 */
export function logoutWindowStartMin(day: number): number {
  return day <= 3 ? 15 * 60 + 20 : 16 * 60 + 40;
}

export function logoutUnlockedNow(day: number, traineeCountryCode: string | null): boolean {
  const c = traineeCountryCode ? countryByCode(traineeCountryCode) : null;
  const tz = c?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const startMin = logoutWindowStartMin(day);
  const sim = useTimeSim.getState();
  let cur: number;
  if (sim.enabled && sim.date) {
    const [hh, mm] = (sim.time || "00:00").split(":").map(Number);
    cur = (hh || 0) * 60 + (mm || 0);
  } else {
    cur = nowMinutesInTz(tz);
  }
  return cur >= startMin;
}

/** Titles of checklist tasks that are gated by the logout window above. */
export const LOGOUT_ONLY_TASK_TITLES = new Set<string>([
  "Launch Ice breaker (Logout)",
  "Tab no answer (empty)",
  "PM asked about next communication",
]);

export function formatLogoutWindow(day: number): string {
  return day <= 3 ? "3:20 PM" : "4:40 PM";
}
