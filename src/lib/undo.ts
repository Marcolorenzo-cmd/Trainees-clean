import { supabase } from "@/integrations/supabase/client";
import { getWsId } from "./workspace";

/**
 * Diff-based Undo/Redo, scoped to actions this device performed.
 *
 * For each mutation we capture a `before` snapshot, run the mutation,
 * then capture an `after` snapshot. The undo entry stores only the rows
 * that actually changed between before/after (per table, keyed by id or
 * workspace_id+key). Undo reverts THOSE rows only, and only when the
 * current DB row still matches `after` — if another device has since
 * modified the row, we skip it so we never clobber someone else's edit.
 *
 * The stack lives in module memory (per-tab), so other devices/tabs
 * cannot see or trigger this device's undo history.
 */

type Row = Record<string, unknown>;
type TableKey = "trainees" | "evaluations" | "settings" | "submissions";
type Snap = {
  trainees: Row[];
  evaluations: Row[];
  settings: Row[];
  submissions: Row[];
};
/** A per-row change: before=null means row was inserted; after=null means deleted. */
type Change = { key: string; before: Row | null; after: Row | null };
type Entry = {
  label: string;
  ws: string;
  at: number;
  changes: Record<TableKey, Change[]>;
};

const MAX = 20;
const past: Entry[] = [];
const future: Entry[] = [];
const listeners = new Set<() => void>();
let busy = false;

function notify() { listeners.forEach((l) => { try { l(); } catch { /* noop */ } }); }

async function capture(): Promise<Snap> {
  const ws = getWsId();
  const [t, e, s, sub] = await Promise.all([
    supabase.from("trainees").select("*").eq("workspace_id", ws),
    supabase.from("admin_evaluations").select("*").eq("workspace_id", ws),
    supabase.from("app_settings").select("*").eq("workspace_id", ws),
    supabase.from("task_submissions").select("*").eq("workspace_id", ws),
  ]);
  return {
    trainees: (t.data ?? []) as Row[],
    evaluations: (e.data ?? []) as Row[],
    settings: (s.data ?? []) as Row[],
    submissions: (sub.data ?? []) as Row[],
  };
}

function rowKey(table: TableKey, row: Row): string {
  if (table === "settings") return String(row.key ?? "");
  return String(row.id ?? "");
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== "object" || typeof b !== "object") return a === b;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
}

function diffTable(table: TableKey, before: Row[], after: Row[]): Change[] {
  const bMap = new Map<string, Row>();
  const aMap = new Map<string, Row>();
  for (const r of before) bMap.set(rowKey(table, r), r);
  for (const r of after) aMap.set(rowKey(table, r), r);
  const keys = new Set<string>([...bMap.keys(), ...aMap.keys()]);
  const out: Change[] = [];
  for (const k of keys) {
    const b = bMap.get(k) ?? null;
    const a = aMap.get(k) ?? null;
    if (b && a && deepEqual(b, a)) continue;
    out.push({ key: k, before: b, after: a });
  }
  return out;
}

function diffSnaps(before: Snap, after: Snap): Entry["changes"] {
  return {
    trainees: diffTable("trainees", before.trainees, after.trainees),
    evaluations: diffTable("evaluations", before.evaluations, after.evaluations),
    settings: diffTable("settings", before.settings, after.settings),
    submissions: diffTable("submissions", before.submissions, after.submissions),
  };
}

const TABLE_NAMES: Record<TableKey, "trainees" | "admin_evaluations" | "app_settings" | "task_submissions"> = {
  trainees: "trainees",
  evaluations: "admin_evaluations",
  settings: "app_settings",
  submissions: "task_submissions",
};

async function fetchCurrentRow(table: TableKey, ws: string, key: string): Promise<Row | null> {
  const name = TABLE_NAMES[table];
  const q: any = supabase.from(name).select("*").eq("workspace_id", ws);
  const { data } = table === "settings"
    ? await q.eq("key", key).maybeSingle()
    : await q.eq("id", key).maybeSingle();
  return (data as Row | null) ?? null;
}

/**
 * Apply a set of changes in the given direction.
 * - direction="undo": move each row from `after` → `before`, but only if the
 *   current DB row still deep-equals `after` (nobody else has touched it).
 * - direction="redo": move each row from `before` → `after`, but only if the
 *   current DB row still deep-equals `before`.
 * Skipped rows are silently ignored so remote edits are preserved.
 */
async function applyChanges(entry: Entry, direction: "undo" | "redo"): Promise<void> {
  const ws = entry.ws;
  const tables: TableKey[] = ["submissions", "evaluations", "settings", "trainees"];
  for (const table of tables) {
    const name = TABLE_NAMES[table];
    for (const ch of entry.changes[table]) {
      const expected = direction === "undo" ? ch.after : ch.before;
      const target = direction === "undo" ? ch.before : ch.after;
      const current = await fetchCurrentRow(table, ws, ch.key);

      // Skip if another device modified the row after our action.
      // Special case: if we expected the row to exist and it's gone (or vice
      // versa) but the target matches current, treat as already-applied.
      if (!deepEqual(current, expected)) {
        if (deepEqual(current, target)) continue; // already in desired state
        continue; // conflict — leave remote edit alone
      }

      if (target === null) {
        // delete
        const del: any = supabase.from(name).delete().eq("workspace_id", ws);
        const { error } = table === "settings"
          ? await del.eq("key", ch.key)
          : await del.eq("id", ch.key);
        if (error) console.warn("[undo] delete failed", name, ch.key, error.message);
      } else {
        // insert or update via upsert
        const conflict = table === "settings" ? "workspace_id,key" : "id";
        const { error } = await supabase.from(name).upsert(target as any, { onConflict: conflict });
        if (error) console.warn("[undo] upsert failed", name, ch.key, error.message);
      }
    }
  }
}

/**
 * Take a snapshot of current state before running `mutation`.
 * If the mutation throws, the snapshot is dropped.
 */
export async function withUndo<T>(label: string, mutation: () => Promise<T> | T): Promise<T> {
  if (busy) return await mutation(); // don't nest snapshots during restore
  let before: Snap | null = null;
  try {
    before = await capture();
  } catch {
    // If capture fails, still run the mutation so the app isn't blocked.
    return await mutation();
  }
  const out = await mutation();
  try {
    const after = await capture();
    const changes = diffSnaps(before, after);
    const hasChanges = (Object.values(changes) as Change[][]).some((arr) => arr.length > 0);
    if (hasChanges) {
      past.push({ label, ws: getWsId(), at: Date.now(), changes });
      while (past.length > MAX) past.shift();
      future.length = 0;
      notify();
    }
  } catch {
    // If capture-after fails, drop the entry rather than store a bad diff.
  }
  return out;
}

export function canUndo() { return past.length > 0; }
export function canRedo() { return future.length > 0; }
export function peekUndoLabel() { return past.length ? past[past.length - 1].label : null; }
export function peekRedoLabel() { return future.length ? future[future.length - 1].label : null; }

export async function undo(): Promise<string | null> {
  if (!past.length || busy) return null;
  busy = true;
  try {
    const prev = past.pop()!;
    await applyChanges(prev, "undo");
    future.push(prev);
    while (future.length > MAX) future.shift();
    notify();
    return prev.label;
  } finally { busy = false; }
}

export async function redo(): Promise<string | null> {
  if (!future.length || busy) return null;
  busy = true;
  try {
    const next = future.pop()!;
    await applyChanges(next, "redo");
    past.push(next);
    while (past.length > MAX) past.shift();
    notify();
    return next.label;
  } finally { busy = false; }
}

export function clearUndoHistory() {
  past.length = 0;
  future.length = 0;
  notify();
}

export function subscribeUndo(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** React hook returning live state of the undo stack. */
import { useEffect, useState } from "react";
export function useUndoState() {
  const [, tick] = useState(0);
  useEffect(() => subscribeUndo(() => tick((n) => n + 1)), []);
  return {
    canUndo: canUndo(),
    canRedo: canRedo(),
    undoLabel: peekUndoLabel(),
    redoLabel: peekRedoLabel(),
  };
}