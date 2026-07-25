import { supabase } from "@/integrations/supabase/client";
import { getWsId } from "./workspace";

/**
 * Restore points (v4) — always a full workspace snapshot.
 *
 * The restore feature intentionally has no category picker anymore. A saved
 * restore point includes the trainee roster, trainee work, attendance, admin
 * records/settings/logs, coach records, chat rows, and referenced uploads.
 */
export type BackupCategory =
  | "csv_imports"
  | "evaluations"
  | "corrections"
  | "trainee_checklists"
  | "location"
  | "schedule"
  | "everything";

export const BACKUP_CATEGORY_LABELS: Record<BackupCategory, string> = {
  csv_imports: "CSV imported trainees",
  evaluations: "Evaluations (verified tasks)",
  corrections: "Corrections (mistakes + photos)",
  trainee_checklists: "Trainee checklists",
  location: "Location (country settings)",
  schedule: "Schedule (dates & times)",
  everything: "EVERYTHING (full site + cloud snapshot)",
};

export const ALL_CATEGORIES: BackupCategory[] = [
  "csv_imports",
  "evaluations",
  "corrections",
  "trainee_checklists",
  "location",
  "schedule",
];

// Workspace-scoped tables included in every full restore point.
const WORKSPACE_TABLES = [
  "trainees",
  "training_schedule",
  "admin_evaluations",
  "app_settings",
  "task_submissions",
  "attendance",
  "attendance_logs",
  "batch_archives",
  "chat_messages",
  "chat_mutes",
  "chat_reads",
  "coach_profiles",
] as const;

// Tables without workspace_id that still belong to this workspace through trainee_id.
const TRAINEE_RELATED_TABLES = ["account_checks", "trainee_credentials"] as const;

const FULL_TABLES = [...WORKSPACE_TABLES, ...TRAINEE_RELATED_TABLES] as const;
const STORAGE_BUCKETS = new Set(["screenshots", "mistakes", "chat"]);
const TABLES = ["trainees", "training_schedule", "admin_evaluations", "app_settings", "task_submissions"] as const;
const PREFIX = "LVBACKUP::v4::";
const LEGACY_GLOBAL_TABLES = new Set(["workspaces", "coach_chat_messages", "coach_chat_mutes"]);

function encode(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}
function decode(encoded: string): string {
  const bin = atob(encoded);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function parseStorageRef(value: string): { bucket: string; path: string } | null {
  if (!value) return null;
  const direct = value.match(/^(screenshots|mistakes|chat)\/(.+)$/);
  if (direct?.[1] && direct?.[2]) return { bucket: direct[1], path: direct[2] };
  try {
    const u = new URL(value);
    const m = u.pathname.match(/\/storage\/v1\/object\/(?:sign|public|authenticated)\/([^/]+)\/(.+)$/);
    if (!m) return null;
    const bucket = decodeURIComponent(m[1]);
    const path = decodeURIComponent(m[2]);
    if (!STORAGE_BUCKETS.has(bucket) || !path) return null;
    return { bucket, path };
  } catch {
    return null;
  }
}

function collectStorageRefs(value: unknown, refs = new Map<string, { bucket: string; path: string }>()) {
  if (typeof value === "string") {
    const ref = parseStorageRef(value);
    if (ref) refs.set(`${ref.bucket}/${ref.path}`, ref);
    return refs;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectStorageRefs(item, refs));
    return refs;
  }
  if (value && typeof value === "object") {
    Object.values(value as Record<string, unknown>).forEach((item) => collectStorageRefs(item, refs));
  }
  return refs;
}

async function snapshotStorage(
  tables: Record<string, any[]>,
  onProgress?: (info: { phase: "storage"; done: number; total: number }) => void,
) {
  const refs = Array.from(collectStorageRefs(tables).values());
  const total = refs.length;
  const objects: any[] = [];
  const errors: string[] = [];
  let done = 0;
  onProgress?.({ phase: "storage", done, total });
  const concurrency = 8;
  let cursor = 0;
  async function worker() {
    while (cursor < refs.length) {
      const idx = cursor++;
      const ref = refs[idx];
      try {
        const { data, error } = await supabase.storage.from(ref.bucket).download(ref.path);
        if (error || !data) {
          const msg = String(error?.message || "download failed");
          // Orphaned references (file deleted from storage but row still points at it)
          // are expected and shouldn't be surfaced as warnings on every save.
          if (!/not\s*found|no such|does not exist|404/i.test(msg)) {
            errors.push(`${ref.bucket}/${ref.path}: ${msg}`);
          }
        } else {
          const bytes = new Uint8Array(await data.arrayBuffer());
          objects.push({
            bucket: ref.bucket,
            path: ref.path,
            contentType: data.type || "application/octet-stream",
            size: bytes.byteLength,
            data: bytesToBase64(bytes),
          });
        }
      } catch (e: any) {
        errors.push(`${ref.bucket}/${ref.path}: ${e?.message || "download failed"}`);
      }
      done++;
      onProgress?.({ phase: "storage", done, total });
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, refs.length || 1) }, worker));
  return { version: 1, objects, errors };
}

async function restoreStorage(
  storage: any,
  onProgress?: (info: { phase: "storage"; done: number; total: number }) => void,
): Promise<{ restored: number; failed: number }> {
  const objects = Array.isArray(storage?.objects) ? storage.objects : [];
  const total = objects.length;
  let restored = 0;
  let failed = 0;
  let done = 0;
  onProgress?.({ phase: "storage", done, total });
  const concurrency = 8;
  let cursor = 0;
  async function worker() {
    while (cursor < objects.length) {
      const idx = cursor++;
      const obj = objects[idx];
      const bucket = String(obj?.bucket || "");
      const path = String(obj?.path || "");
      const data = String(obj?.data || "");
      if (STORAGE_BUCKETS.has(bucket) && path && data) {
        try {
          const bytes = base64ToBytes(data);
          const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
          const blob = new Blob([arrayBuffer], { type: String(obj?.contentType || "application/octet-stream") });
          const { error } = await supabase.storage.from(bucket).upload(path, blob, {
            upsert: true,
            contentType: blob.type || "application/octet-stream",
          });
          if (error) failed++;
          else restored++;
        } catch {
          failed++;
        }
      }
      done++;
      onProgress?.({ phase: "storage", done, total });
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, objects.length || 1) }, worker));
  return { restored, failed };
}

export type BackupProgress =
  | { phase: "tables"; table: string; index: number; total: number }
  | { phase: "storage"; done: number; total: number }
  | { phase: "encoding" };

export async function createBackup(
  _categories: BackupCategory[] = ["everything"],
  onProgress?: (info: BackupProgress) => void,
): Promise<{ code: string; filename: string; storageWarnings: string[] }> {
  const ws = getWsId();
  const payload: any = {
    version: 4,
    created_at: new Date().toISOString(),
    workspace_id: ws,
    scope: "workspace",
    categories: ["everything"],
    everything: true,
    tables: {},
  };
  const warnings: string[] = [];
  const totalTableSteps = WORKSPACE_TABLES.length + TRAINEE_RELATED_TABLES.length;
  let stepIdx = 0;
  // Snapshot all workspace tables first.
  for (const t of WORKSPACE_TABLES) {
    onProgress?.({ phase: "tables", table: t, index: ++stepIdx, total: totalTableSteps });
    const { data, error } = await (supabase.from(t as any) as any).select("*").eq("workspace_id", ws);
    if (error) throw error;
    payload.tables[t] = data || [];
  }
  // Then include records that belong to this workspace through the trainee ids.
  const traineeIds = (payload.tables.trainees || []).map((r: any) => r.id).filter(Boolean);
  for (const t of TRAINEE_RELATED_TABLES) {
    onProgress?.({ phase: "tables", table: t, index: ++stepIdx, total: totalTableSteps });
    if (!traineeIds.length) {
      payload.tables[t] = [];
      continue;
    }
    const { data, error } = await (supabase.from(t as any) as any).select("*").in("trainee_id", traineeIds);
    if (error) {
      payload.tables[t] = [];
      warnings.push(`${t}: ${error.message}`);
      continue;
    }
    payload.tables[t] = data || [];
  }
  payload.storage = await snapshotStorage(payload.tables, onProgress);
  onProgress?.({ phase: "encoding" });
  // v4 stores JSON directly so image data is not base64-wrapped twice. Legacy
  // v1-v3 restore points are still decoded by restoreBackup below.
  const code = PREFIX + JSON.stringify(payload);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return { code, filename: `restore-point-${stamp}.lvbackup`, storageWarnings: [...warnings, ...(payload.storage.errors || [])] };
}

export function downloadBackup(code: string, filename: string) {
  const blob = new Blob([code], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function restoreBackup(
  coded: string,
  _categories: BackupCategory[] = ["everything"],
  onProgress?: (info: BackupProgress) => void,
): Promise<{ counts: Record<string, number>; storage: { restored: number; failed: number }; warnings: string[] }> {
  const trimmed = coded.trim();
  let body = "";
  let rawJson = false;
  if (trimmed.startsWith(PREFIX)) { body = trimmed.slice(PREFIX.length); rawJson = true; }
  else if (trimmed.startsWith("LVBACKUP::v3::")) body = trimmed.slice("LVBACKUP::v3::".length);
  else if (trimmed.startsWith("LVBACKUP::v2::")) body = trimmed.slice("LVBACKUP::v2::".length);
  else if (trimmed.startsWith("LVBACKUP::v1::")) body = trimmed.slice("LVBACKUP::v1::".length);
  else throw new Error("Invalid restore point file.");

  let payload: any;
  try {
    payload = JSON.parse(rawJson ? body : decode(body));
  } catch {
    try {
      payload = JSON.parse(decode(body));
    } catch {
      throw new Error("Restore point file is corrupted or has been modified.");
    }
  }
  if (!payload?.tables) throw new Error("Restore point payload is missing data.");

  const ws = getWsId();
  const counts: Record<string, number> = {};
  const warnings: string[] = [];
  const skippedTables = new Set<string>();
  const tables = payload.tables as Record<string, any[]>;
  const hasTable = (t: string) => Object.prototype.hasOwnProperty.call(tables, t);
  const restorableTables = new Set<string>(FULL_TABLES);
  const shouldRestoreTable = (t: string) => hasTable(t) && restorableTables.has(t) && !LEGACY_GLOBAL_TABLES.has(t);

  // Restore uploaded files first so restored rows immediately point to objects
  // that exist. Old restore files simply won't have a storage section.
  const storage = await restoreStorage(payload.storage, onProgress);

  const currentTrainees = await supabase.from("trainees").select("id").eq("workspace_id", ws);
  if (currentTrainees.error) throw new Error(`Failed reading trainees: ${currentTrainees.error.message}`);
  const currentTraineeIds = ((currentTrainees.data || []) as any[]).map((r) => r.id).filter(Boolean);

  const wipeRelated = async (table: string) => {
    if (!currentTraineeIds.length) return true;
    const r = await (supabase.from(table as any) as any).delete().in("trainee_id", currentTraineeIds);
    if (r.error) {
      warnings.push(`Skipped ${table}: ${r.error.message}`);
      return false;
    }
    return true;
  };
  const wipeWorkspace = async (table: string) => {
    const r = await (supabase.from(table as any) as any).delete().eq("workspace_id", ws);
    if (r.error) throw new Error(`Failed clearing ${table}: ${r.error.message}`);
  };

  // Child/related rows before parents. No fake id filter is used, because some
  // restored tables use composite primary keys or user_id instead of id.
  const wipeOrder = [
    "account_checks",
    "trainee_credentials",
    "admin_evaluations",
    "task_submissions",
    "attendance_logs",
    "attendance",
    "chat_reads",
    "chat_mutes",
    "chat_messages",
    "batch_archives",
    "training_schedule",
    "coach_profiles",
    "app_settings",
    "trainees",
  ];
  for (const t of wipeOrder) {
    if (!shouldRestoreTable(t)) continue;
    if (TRAINEE_RELATED_TABLES.includes(t as any)) {
      const ok = await wipeRelated(t);
      if (!ok) skippedTables.add(t);
    } else {
      await wipeWorkspace(t);
    }
  }

  // Tables that may contain rows whose foreign keys don't line up with this
  // (possibly remixed) project — restore best-effort per row.
  const SOFT_TABLES = new Set<string>(["coach_profiles"]);

  const insertRows = async (table: string, rows: any[]) => {
    counts[table] = rows.length;
    if (!rows.length) return;
    const workspaceScoped = (WORKSPACE_TABLES as readonly string[]).includes(table);
    const rewritten = rows.map((r) => workspaceScoped ? { ...r, workspace_id: ws } : { ...r });

    if (SOFT_TABLES.has(table)) {
      let inserted = 0;
      let skipped = 0;
      for (const row of rewritten) {
        const { error } = await (supabase.from(table as any) as any).insert(row);
        if (error) skipped++;
        else inserted++;
      }
      counts[table] = inserted;
      if (skipped > 0) warnings.push(`${table}: skipped ${skipped} row(s) that reference users not present in this project`);
      return;
    }

    const chunk = 500;
    for (let i = 0; i < rewritten.length; i += chunk) {
      const { error } = await (supabase.from(table as any) as any).insert(rewritten.slice(i, i + chunk));
      if (error) {
        if (TRAINEE_RELATED_TABLES.includes(table as any)) {
          counts[table] = 0;
          warnings.push(`Skipped ${table}: ${error.message}`);
          return;
        }
        throw new Error(`Failed restoring ${table}: ${error.message}`);
      }
    }
  };

  // Parents before children; ids are preserved so uploaded/chat/read/evaluation
  // references continue to point at the exact restored records.
  const restoreOrder = [
    "trainees",
    "app_settings",
    "coach_profiles",
    "training_schedule",
    "batch_archives",
    "chat_messages",
    "chat_mutes",
    "chat_reads",
    "attendance",
    "attendance_logs",
    "task_submissions",
    "admin_evaluations",
    "trainee_credentials",
    "account_checks",
  ];
  for (const t of restoreOrder) {
    if (shouldRestoreTable(t) && !skippedTables.has(t)) await insertRows(t, (tables[t] || []) as any[]);
  }
  return { counts, storage, warnings };
}
