import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getWsId } from "./workspace";

/**
 * Online-synced admin settings (shared across all devices).
 *  - admin_country  : "PH" / "NG" / ...
 *  - admin_day      : 1..6
 *  - announcement   : latest announced score snapshot (or null)
 */

export type AnnouncedScore = {
  day: number;
  date: string;
  headers: string[];
  rows: (string | number)[][];
  announced_at: string;
} | null;

export async function getSetting<T>(key: string): Promise<T | null> {
  const ws = getWsId();
  const { data } = await supabase
    .from("app_settings")
    .select("value")
    .eq("workspace_id", ws)
    .eq("key", key)
    .maybeSingle();
  return ((data?.value as unknown) as T) ?? null;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const ws = getWsId();
  if (value === null || value === undefined) {
    const { error } = await supabase
      .from("app_settings")
      .delete()
      .eq("workspace_id", ws)
      .eq("key", key);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from("app_settings").upsert(
    { workspace_id: ws, key, value: value as any, updated_at: new Date().toISOString() } as any,
    { onConflict: "workspace_id,key" },
  );
  if (error) throw error;
}

export function useSetting<T>(key: string, initial: T): [T, (v: T) => Promise<void>, boolean] {
  const [val, setVal] = useState<T>(initial);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const v = await getSetting<T>(key);
      if (alive) {
        if (v !== null && v !== undefined) setVal(v);
        setLoaded(true);
      }
    })();
    const ws = getWsId();
    const channelName = `app_settings:${ws}:${key}:${Math.random().toString(36).slice(2)}`;
    const ch = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_settings", filter: `key=eq.${key}` },
        (payload: any) => {
          const rowWs = payload.new?.workspace_id ?? payload.old?.workspace_id;
          if (rowWs && rowWs !== ws) return;
          if (payload.eventType === "DELETE") {
            setVal(initial);
            return;
          }
          const v = payload.new?.value;
          if (v === null) setVal(initial);
          else if (v !== undefined) setVal(v as T);
        },
      )
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(ch);
    };
  }, [key]);

  const update = async (v: T) => {
    setVal(v);
    await setSetting(key, v);
  };
  return [val, update, loaded];
}
