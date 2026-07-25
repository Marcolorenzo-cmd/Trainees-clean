import { supabase } from "@/integrations/supabase/client";
import { getWsId } from "@/lib/workspace";

export type BatchSnapshot = {
  trainees: any[];
  task_submissions: any[];
  admin_evaluations: any[];
  chat_messages: any[];
  training_schedule: any[];
  app_settings?: any[];
  attendance?: any[];
  attendance_logs?: any[];
  attendance_report_snapshots?: any[];
  archived_by_country?: string | null;
};

export type BatchArchive = {
  id: string;
  workspace_id: string;
  name: string;
  seq: number;
  trainee_count: number;
  submission_count: number;
  snapshot: BatchSnapshot;
  archived_at: string;
};

export async function listBatches(): Promise<BatchArchive[]> {
  const ws = getWsId();
  const { data, error } = await supabase
    .from("batch_archives")
    .select("id, workspace_id, name, seq, trainee_count, submission_count, archived_at")
    .eq("workspace_id", ws)
    .order("archived_at", { ascending: false });
  if (error) throw error;
  return (data as any) || [];
}

export async function loadBatch(id: string): Promise<BatchArchive | null> {
  const ws = getWsId();
  const { data, error } = await supabase
    .from("batch_archives")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", ws)
    .maybeSingle();
  if (error) throw error;
  return (data as any) || null;
}

export async function nextBatchSeq(): Promise<number> {
  const ws = getWsId();
  const { data } = await supabase
    .from("batch_archives")
    .select("seq")
    .eq("workspace_id", ws)
    .order("seq", { ascending: false })
    .limit(1);
  const top = (data && data[0]?.seq) || 0;
  return top + 1;
}

/** Snapshot everything for this workspace, save it, then wipe live per-batch data. */
export async function archiveCurrentBatch(name: string): Promise<BatchArchive> {
  const ws = getWsId();
  const [trainees, submissions, evals, chats, schedule, settings, attendance, attendanceLogs, reportSnaps] = await Promise.all([
    supabase.from("trainees").select("*").eq("workspace_id", ws),
    supabase.from("task_submissions").select("*").eq("workspace_id", ws),
    supabase.from("admin_evaluations").select("*").eq("workspace_id", ws),
    supabase.from("chat_messages").select("*").eq("workspace_id", ws),
    supabase.from("training_schedule").select("*").eq("workspace_id", ws),
    supabase.from("app_settings").select("*").eq("workspace_id", ws),
    supabase.from("attendance").select("*").eq("workspace_id", ws),
    supabase.from("attendance_logs").select("*").eq("workspace_id", ws),
    supabase.from("attendance_report_snapshots").select("*").eq("workspace_id", ws),
  ]);

  const snapshot: BatchSnapshot = {
    trainees: trainees.data || [],
    task_submissions: submissions.data || [],
    admin_evaluations: evals.data || [],
    chat_messages: chats.data || [],
    training_schedule: schedule.data || [],
    app_settings: settings.data || [],
    attendance: attendance.data || [],
    attendance_logs: attendanceLogs.data || [],
    attendance_report_snapshots: reportSnaps.data || [],
  };

  const seq = await nextBatchSeq();

  const { data: inserted, error: insErr } = await supabase
    .from("batch_archives")
    .insert({
      workspace_id: ws,
      name,
      seq,
      trainee_count: snapshot.trainees.length,
      submission_count: snapshot.task_submissions.length,
      snapshot: snapshot as any,
    })
    .select()
    .single();
  if (insErr) throw insErr;

  // Wipe live batch data (keep schedule/coach profiles/workspace).
  const traineeIds = snapshot.trainees.map((t) => t.id);
  await Promise.all([
    supabase.from("task_submissions").delete().eq("workspace_id", ws),
    supabase.from("admin_evaluations").delete().eq("workspace_id", ws),
    supabase.from("chat_messages").delete().eq("workspace_id", ws),
    supabase.from("attendance").delete().eq("workspace_id", ws),
    supabase.from("attendance_logs").delete().eq("workspace_id", ws),
    supabase.from("attendance_report_snapshots").delete().eq("workspace_id", ws),
    // Reset attendance-report coach-filled buckets and overrides so the
    // report starts clean for the next batch.
    supabase
      .from("app_settings")
      .delete()
      .eq("workspace_id", ws)
      .in("key", ["attendance_report_manual", "attendance_report_overrides"]),
    traineeIds.length
      ? supabase.from("chat_reads").delete().eq("workspace_id", ws).in("trainee_id", traineeIds)
      : Promise.resolve({}),
    traineeIds.length
      ? supabase.from("chat_mutes").delete().eq("workspace_id", ws).in("trainee_id", traineeIds)
      : Promise.resolve({}),
  ]);
  await supabase.from("trainees").delete().eq("workspace_id", ws);

  return inserted as any;
}

export async function deleteBatch(id: string): Promise<void> {
  const { error } = await supabase.from("batch_archives").delete().eq("id", id);
  if (error) throw error;
}

export async function renameBatch(id: string, name: string): Promise<void> {
  const { error } = await supabase.from("batch_archives").update({ name }).eq("id", id);
  if (error) throw error;
}

/** Overwrite a saved batch snapshot (used by the archive's Edit mode). */
export async function updateBatchSnapshot(id: string, snapshot: BatchSnapshot): Promise<void> {
  const { error } = await supabase
    .from("batch_archives")
    .update({
      snapshot: snapshot as any,
      trainee_count: snapshot.trainees.length,
      submission_count: snapshot.task_submissions.length,
    })
    .eq("id", id);
  if (error) throw error;
}