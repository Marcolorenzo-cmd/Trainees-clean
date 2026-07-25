import { EXCLUDED_SCORE_COLUMNS, expandTaskColumns, tasksForDay } from "./tasks";
import { dayDateString, weekdayName } from "./time";

export type ScoreSnapshot = {
  day: number;
  date: string;
  headers: string[]; // first row: ["Source id","Name", <wkday>, ...columns]
  rows: (string | number)[][];
};

export function buildScoreSnapshot(
  day: number,
  startDate: string | null,
  trainees: any[],
  evals: any[],
): ScoreSnapshot {
  const dayDate = startDate ? dayDateString(startDate, day) : "";
  const wkday = dayDate ? weekdayName(dayDate) : `Day ${day}`;
  const allCols: string[] = tasksForDay(day).flatMap(expandTaskColumns);
  // Exclude Launch Ice breaker (Login/Logout) columns from the score report.
  const columns = allCols.filter((c) => !EXCLUDED_SCORE_COLUMNS.has(c));
  const headers = ["Source id", "Name", wkday, ...columns];
  const rows = trainees.map((t) => {
    const ev = evals.find((e) => e.trainee_id === t.id && e.day_number === day);
    const verified = ev?.verified_tasks || {};
    const taskScores: number[] = columns.map((c) => (verified[c] ? 1 : 0));
    const total = taskScores.reduce((a, b) => a + b, 0);
    return [t.source_id, t.full_name, total, ...taskScores] as (string | number)[];
  });
  return { day, date: dayDate, headers, rows };
}
