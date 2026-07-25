import { useTimeSim } from "@/stores/timeSim";
import { countryByCode } from "./tasks";

export function getCurrentSystemTime(): Date {
  const s = useTimeSim.getState();
  if (s.enabled && s.date) {
    const [y, m, d] = s.date.split("-").map(Number);
    const [hh, mm] = (s.time || "00:00").split(":").map(Number);
    return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);
  }
  return new Date();
}

// Return a UTC instant whose wall-clock reading in `tz` equals the spoofed
// date/time (when spoofing is on) or "right now" (when it isn't). This keeps
// stored ISO timestamps consistent with what the coach typed, regardless of
// the browser's own timezone.
export function getCurrentInstantInTz(tz: string | null | undefined): Date {
  const s = useTimeSim.getState();
  if (!(s.enabled && s.date)) return new Date();
  const zone = tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [y, m, d] = s.date.split("-").map(Number);
  const [hh, mm] = (s.time || "00:00").split(":").map(Number);
  const wallUtcMs = Date.UTC(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);
  // Read what wall-time that UTC instant looks like in `tz`, derive the
  // offset, then subtract it so the resulting instant renders as the wall
  // time we wanted in that zone.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(wallUtcMs));
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const asTzMs = Date.UTC(
    Number(p.year), Number(p.month) - 1, Number(p.day),
    p.hour === "24" ? 0 : Number(p.hour),
    Number(p.minute), Number(p.second),
  );
  const offset = asTzMs - wallUtcMs;
  return new Date(wallUtcMs - offset);
}

// Get hour & minute in a given IANA timezone for a UTC instant
function partsInTz(date: Date, tz: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour === "24" ? "0" : p.hour),
    minute: Number(p.minute),
  };
}

export function localDateStringInTz(date: Date, tz: string): string {
  const p = partsInTz(date, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function isLoginAllowed(countryCode: string): boolean {
  const c = countryByCode(countryCode);
  if (!c) return false;
  const sim = useTimeSim.getState();
  // When sim is enabled, treat the entered time as local time in the trainee's country.
  if (sim.enabled) {
    const [hh, mm] = (sim.time || "00:00").split(":").map(Number);
    if (hh > c.openHour) return true;
    if (hh === c.openHour && mm >= c.openMin) return true;
    return false;
  }
  const now = getCurrentSystemTime();
  const p = partsInTz(now, c.tz);
  if (p.hour > c.openHour) return true;
  if (p.hour === c.openHour && p.minute >= c.openMin) return true;
  return false;
}

// Compute training day (1-6) given schedule start date + country
export function computeTrainingDay(startDateISO: string | null, countryCode: string | null): number | null {
  const sim = useTimeSim.getState();
  if (sim.enabled && sim.forcedDay && sim.forcedDay !== "auto") {
    return Number(sim.forcedDay);
  }
  if (!startDateISO) return null;
  let today: string;
  if (sim.enabled && sim.date) {
    // Treat sim date as already country-local.
    today = sim.date;
  } else {
    const c = countryCode ? countryByCode(countryCode) : null;
    const tz = c?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
    today = localDateStringInTz(getCurrentSystemTime(), tz);
  }
  const [sy, sm, sd] = startDateISO.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  const start = Date.UTC(sy, sm - 1, sd);
  const cur = Date.UTC(ty, tm - 1, td);
  const diff = Math.floor((cur - start) / 86400000) + 1;
  if (diff < 1) return null;
  if (diff > 6) return 6;
  return diff;
}

// Returns date/time string formatted in the given country's timezone, for display.
export function nowInCountry(countryCode: string | null): { date: string; time: string; tz: string } {
  const c = countryCode ? countryByCode(countryCode) : null;
  const tz = c?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = getCurrentSystemTime();
  const p = partsInTz(now, tz);
  return {
    date: `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`,
    time: `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`,
    tz: c?.tzLabel || tz,
  };
}

// Real (non-spoofed) variant — the coach-facing admin panel always shows
// wall-clock time, ignoring the trainee-side Time Simulator.
export function nowInCountryReal(countryCode: string | null): { date: string; time: string; tz: string } {
  const c = countryCode ? countryByCode(countryCode) : null;
  const tz = c?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const p = partsInTz(new Date(), tz);
  return {
    date: `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`,
    time: `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`,
    tz: c?.tzLabel || tz,
  };
}




export function dayDateString(startDateISO: string, dayNumber: number): string {
  const [y, m, d] = startDateISO.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + (dayNumber - 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function weekdayName(dateISO: string): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dt.getUTCDay()];
}
