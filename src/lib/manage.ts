import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getWsId } from "./workspace";
import {
  applyTaskOverrides,
  applyCorrectionOverrides,
  applyInstructionOverrides,
  type TaskOverride,
} from "./tasks";

export const MANAGE_TASKS_KEY = "manage_tasks_v1";
export const MANAGE_CORRECTIONS_KEY = "manage_corrections_v1";
export const MANAGE_INSTRUCTIONS_KEY = "manage_instructions_v1";
export const MANAGE_ANNOUNCEMENTS_KEY = "manage_announcements_v1";

export type Announcement = {
  id: string;
  day: number;
  title: string;
  instruction: string;
  blocks?: AnnBlock[];
  /** Extra days this announcement appears on (in addition to `day`). */
  visibleDays?: number[];
};

export type AnnTextBlock = { id: string; type: "text"; text: string; visibleDays?: number[] };
export type AnnListBlock = { id: string; type: "list"; items: string[]; visibleDays?: number[] };
export type AnnChecklistItem = { id: string; text: string };
export type AnnChecklistBlock = {
  id: string;
  type: "checklist";
  items: AnnChecklistItem[];
  /** Days on which this checklist is visible under the trainee's TU login. Empty = use announcement.day. */
  visibleDays: number[];
};
export type AnnBlock = AnnTextBlock | AnnListBlock | AnnChecklistBlock;

export type ManageTasks = Record<number, TaskOverride[]>;
export type ManageCorrections = Record<number, string[]>;
export type ManageInstructions = Record<string, string>;

async function loadKey<T>(key: string): Promise<T | null> {
  const ws = getWsId();
  const { data } = await supabase
    .from("app_settings")
    .select("value")
    .eq("workspace_id", ws)
    .eq("key", key)
    .maybeSingle();
  return ((data?.value as unknown) as T) ?? null;
}

async function refreshAll() {
  const [t, c, i] = await Promise.all([
    loadKey<ManageTasks>(MANAGE_TASKS_KEY),
    loadKey<ManageCorrections>(MANAGE_CORRECTIONS_KEY),
    loadKey<ManageInstructions>(MANAGE_INSTRUCTIONS_KEY),
  ]);
  applyTaskOverrides(t || {});
  applyCorrectionOverrides(c || {});
  applyInstructionOverrides(i || {});
}

/** Hydrate all "Manage" overrides and keep them in sync across devices. */
export function useHydrateManage() {
  useEffect(() => {
    let alive = true;
    refreshAll();
    const ws = getWsId();
    const ch = supabase
      .channel(`manage-overrides:${ws}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_settings" },
        (payload: any) => {
          const rowWs = payload.new?.workspace_id ?? payload.old?.workspace_id;
          if (rowWs && rowWs !== ws) return;
          const key = payload.new?.key ?? payload.old?.key;
          if (!alive) return;
          if (key === MANAGE_TASKS_KEY || key === MANAGE_CORRECTIONS_KEY || key === MANAGE_INSTRUCTIONS_KEY) {
            refreshAll();
          }
        },
      )
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(ch);
    };
  }, []);
}