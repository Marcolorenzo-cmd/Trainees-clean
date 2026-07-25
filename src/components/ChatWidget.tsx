import { useEffect, useMemo, useRef, useState } from "react";
import { StoredImage } from "@/components/StoredImage";
import { MessageCircle, Send, X, Image as ImageIcon, VolumeX, Volume2, Trash2, MoreVertical, MailPlus, Megaphone, CornerUpLeft, Users, Search, Infinity as InfinityIcon, Clock, MessageSquareOff, MessageSquare, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getWsId } from "@/lib/workspace";
import { uploadImage } from "@/lib/uploads";
import { Lightbox } from "@/components/Lightbox";
import { useSetting } from "@/lib/settings";

export const TRAINEE_CHAT_ENABLED_KEY = "trainee_chat_enabled";

type Msg = {
  id: string;
  sender_type: "trainee" | "coach";
  sender_name: string;
  trainee_id: string | null;
  body: string;
  image_url: string | null;
  created_at: string;
  workspace_id?: string;
};

type Mute = { trainee_id: string; muted_until: string; workspace_id?: string };
type Read = { message_id: string; trainee_id: string; reader_name: string; workspace_id?: string };

const PERMANENT_UNTIL = "9999-12-31T00:00:00.000Z";
const PM_PREFIX = "[[PM:";
const RE_PREFIX = "[[RE:";
const BCAST_MARK = "[[BCAST]]";
const BCAST_ACK_KEY = "chat_bcast_acked_v1";
function encodePM(traineeId: string, body: string) {
  return `${PM_PREFIX}${traineeId}]]${body}`;
}
function decodePM(body: string): { traineeId: string; text: string } | null {
  if (!body.startsWith(PM_PREFIX)) return null;
  const end = body.indexOf("]]");
  if (end < 0) return null;
  return { traineeId: body.slice(PM_PREFIX.length, end), text: body.slice(end + 2) };
}
function isBroadcastText(text: string) {
  return text.startsWith(BCAST_MARK);
}
function stripBcast(text: string) {
  return text.startsWith(BCAST_MARK) ? text.slice(BCAST_MARK.length) : text;
}
function loadAckedBcasts(): Set<string> {
  try {
    const raw = localStorage.getItem(BCAST_ACK_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch { return new Set(); }
}
function saveAckedBcasts(s: Set<string>) {
  try { localStorage.setItem(BCAST_ACK_KEY, JSON.stringify([...s])); } catch {}
}
function encodeReply(messageId: string, body: string) {
  return `${RE_PREFIX}${messageId}]]${body}`;
}
function decodeReply(body: string): { messageId: string; text: string } | null {
  if (!body.startsWith(RE_PREFIX)) return null;
  const end = body.indexOf("]]");
  if (end < 0) return null;
  return { messageId: body.slice(RE_PREFIX.length, end), text: body.slice(end + 2) };
}

/**
 * Floating global chat. Single channel — everyone sees everything.
 */
function colorForName(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue}, 70%, 35%)`;
}
/*
 *
 * Props decide who you are. For trainees pass `traineeId` + `fullName`.
 * For the admin, pass nothing (coach = unlimited).
 */
export function ChatWidget({
  traineeId = null,
  fullName = "COACH",
  isAdmin = false,
}: {
  traineeId?: string | null;
  fullName?: string;
  isAdmin?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const pendingImage: File | null = null;
  const setPendingImage = (_: File | null) => { void _; };

  const [busy, setBusy] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Msg | null>(null);
  const [mutes, setMutes] = useState<Record<string, string>>({}); // trainee_id -> muted_until
  const [now, setNow] = useState<number>(Date.now());
  const [trainees, setTrainees] = useState<{ id: string; full_name: string }[]>([]);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [reads, setReads] = useState<Read[]>([]);
  const readKeysRef = useRef<Set<string>>(new Set());
  const sentReadsRef = useRef<Set<string>>(new Set());
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [showMore, setShowMore] = useState(false);
  const [moreSearch, setMoreSearch] = useState("");
  const [traineeChatEnabled, setTraineeChatEnabled] = useSetting<boolean>(TRAINEE_CHAT_ENABLED_KEY, true);
  const [pmTarget, setPmTarget] = useState<{ id: string; full_name: string } | null>(null);
  const [pmPicker, setPmPicker] = useState(false);
  const [pmText, setPmText] = useState("");
  const [pmAllOpen, setPmAllOpen] = useState(false);
  const [pmAllText, setPmAllText] = useState("");
  const [pmAllBusy, setPmAllBusy] = useState(false);
  const [pmIncoming, setPmIncoming] = useState<{ from: string; text: string; image: string | null } | null>(null);
  const [broadcasts, setBroadcasts] = useState<{ id: string; from: string; text: string; image: string | null }[]>([]);
  const ackedBcastRef = useRef<Set<string>>(typeof window !== "undefined" ? loadAckedBcasts() : new Set());
  const seenPmRef = useRef<Set<string>>(new Set());
  const [toast, setToast] = useState<{ id: string; from: string; text: string; image: string | null } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  const panelRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { openRef.current = open; }, [open]);
  const msgIdsRef = useRef<Set<string>>(new Set());
  const isAdminRef = useRef(isAdmin);
  const traineeIdRef = useRef(traineeId);
  useEffect(() => { isAdminRef.current = isAdmin; traineeIdRef.current = traineeId; }, [isAdmin, traineeId]);
  const initialLoadedRef = useRef(false);

  // Sync unacknowledged broadcasts from loaded messages (survives refresh).
  useEffect(() => {
    if (isAdmin || !traineeId) return;
    const acked = ackedBcastRef.current;
    const found: { id: string; from: string; text: string; image: string | null }[] = [];
    for (const m of msgs) {
      const pm = decodePM(m.body || "");
      if (!pm || pm.traineeId !== traineeId) continue;
      if (!isBroadcastText(pm.text)) continue;
      if (acked.has(m.id)) continue;
      found.push({ id: m.id, from: m.sender_name, text: stripBcast(pm.text), image: m.image_url });
    }
    if (found.length) {
      setBroadcasts((prev) => {
        const ids = new Set(prev.map((x) => x.id));
        const merged = [...prev];
        for (const f of found) if (!ids.has(f.id)) merged.push(f);
        return merged;
      });
    }
  }, [msgs, isAdmin, traineeId]);


  // Notification beep (WebAudio — no asset needed).
  const playBeep = () => {
    try {
      const AC = (window.AudioContext || (window as any).webkitAudioContext);
      if (!AC) return;
      const ctx = new AC();
      const now = ctx.currentTime;
      const tone = (freq: number, start: number, dur: number) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, now + start);
        g.gain.exponentialRampToValueAtTime(0.18, now + start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        o.connect(g).connect(ctx.destination);
        o.start(now + start);
        o.stop(now + start + dur + 0.02);
      };
      tone(880, 0, 0.12);
      tone(1320, 0.11, 0.16);
      setTimeout(() => ctx.close(), 500);
    } catch {}
  };

  const showToast = (m: Msg, body: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: m.id, from: m.sender_name, text: body, image: m.image_url });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  };

  const handleIncoming = (m: Msg) => {
    if (!initialLoadedRef.current) return;
    const admin = isAdminRef.current;
    const tid = traineeIdRef.current;
    // Skip own messages.
    if (admin && m.sender_type === "coach") return;
    if (!admin && m.trainee_id && m.trainee_id === tid) return;
    const pm = decodePM(m.body || "");
    // For trainees, only their PM matters from PMs; others' PMs are hidden.
    if (pm && (admin || pm.traineeId !== tid)) return;
    const inner = pm ? pm.text : (m.body || "");
    const re = decodeReply(inner);
    const body = (re ? re.text : inner) || (m.image_url ? "📷 sent an image" : "");
    if (!body) return;
    playBeep();
    if (!openRef.current) showToast(m, body);
  };

  // Tick every 5s for cooldown display & mute expiry.
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(i);
  }, []);

  // Subscribe to trainee presence to know who's currently on the dashboard.
  useEffect(() => {
    const ws = getWsId();
    const ch = supabase.channel(`trainee-presence:${ws}`, {
      config: { presence: { key: isAdmin ? `admin-${Math.random().toString(36).slice(2)}` : (traineeId || `anon-${Math.random().toString(36).slice(2)}`) } },
    });
    const sync = () => {
      const state = ch.presenceState() as Record<string, Array<{ trainee_id?: string }>>;
      const ids = new Set<string>();
      for (const key of Object.keys(state)) {
        for (const entry of state[key]) {
          const id = entry?.trainee_id || key;
          if (id && !id.startsWith("admin-") && !id.startsWith("anon-")) ids.add(id);
        }
      }
      setOnlineIds(ids);
    };
    ch.on("presence", { event: "sync" }, sync)
      .on("presence", { event: "join" }, sync)
      .on("presence", { event: "leave" }, sync)
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && !isAdmin && traineeId) {
          ch.track({ trainee_id: traineeId, full_name: fullName, online_at: new Date().toISOString() });
        }
      });
    return () => { supabase.removeChannel(ch); };
  }, [isAdmin, traineeId, fullName]);

  // Single, stable realtime subscription + polling fallback. Does NOT depend
  // on `open` — re-subscribing each open/close was dropping new messages.
  useEffect(() => {
    let cancelled = false;

    const loadInitial = async () => {
      const ws = getWsId();
      const { data } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(500);
      if (cancelled) return;
      const list = (((data as Msg[]) || []).slice().reverse());
      msgIdsRef.current = new Set(list.map((m) => m.id));
      setMsgs(list);
      // Auto-prune: if we hit the cap, delete anything older than the
      // oldest message we just kept so the DB never grows past ~500.
      if (!cancelled && (data as Msg[] | null)?.length === 500 && list.length > 0) {
        const oldestKept = list[0].created_at;
        supabase
          .from("chat_messages")
          .delete()
          .eq("workspace_id", ws)
          .lt("created_at", oldestKept)
          .then(() => {});
      }
      const { data: m } = await supabase.from("chat_mutes").select("*").eq("workspace_id", ws);
      const mm: Record<string, string> = {};
      (m as Mute[] | null)?.forEach((x) => (mm[x.trainee_id] = x.muted_until));
      if (!cancelled) setMutes(mm);
      const { data: tr } = await supabase.from("trainees").select("id,full_name").eq("workspace_id", ws).order("full_name");
      if (!cancelled) setTrainees((tr as any) || []);
      const { data: rd } = await supabase.from("chat_reads").select("message_id,trainee_id,reader_name").eq("workspace_id", ws);
      if (!cancelled) {
        const rows = (rd as Read[]) || [];
        readKeysRef.current = new Set(rows.map((r) => `${r.message_id}:${r.trainee_id}`));
        setReads(rows);
      }
      initialLoadedRef.current = true;
    };
    loadInitial();

    const ws = getWsId();
    const ch = supabase
      .channel(`chat-ws-${ws}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (p: any) => {
        const m = p.new as Msg;
        if (m.workspace_id && m.workspace_id !== ws) return;
        if (msgIdsRef.current.has(m.id)) return;
        msgIdsRef.current.add(m.id);
        setMsgs((arr) => [...arr, m]);
        const pm = decodePM(m.body || "");
        if (pm && !isAdmin && pm.traineeId === traineeId && !seenPmRef.current.has(m.id)) {
          seenPmRef.current.add(m.id);
          if (isBroadcastText(pm.text)) {
            if (!ackedBcastRef.current.has(m.id)) {
              setBroadcasts((b) => b.some((x) => x.id === m.id) ? b : [...b, { id: m.id, from: m.sender_name, text: stripBcast(pm.text), image: m.image_url }]);
            }
          } else {
            setPmIncoming({ from: m.sender_name, text: pm.text, image: m.image_url });
          }
        }
        if (!openRef.current && !pm) setUnread((u) => u + 1);
        handleIncoming(m);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "chat_messages" }, (p: any) => {
        const id = p.old?.id;
        if (!id) return;
        msgIdsRef.current.delete(id);
        setMsgs((arr) => arr.filter((m) => m.id !== id));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_mutes" }, (p: any) => {
        const w = p.new?.workspace_id ?? p.old?.workspace_id;
        if (w && w !== ws) return;
        setMutes((mm) => {
          const next = { ...mm };
          if (p.eventType === "DELETE") delete next[p.old.trainee_id];
          else next[p.new.trainee_id] = p.new.muted_until;
          return next;
        });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_reads" }, (p: any) => {
        const r = p.new as Read;
        if ((r as any).workspace_id && (r as any).workspace_id !== ws) return;
        const k = `${r.message_id}:${r.trainee_id}`;
        if (readKeysRef.current.has(k)) return;
        readKeysRef.current.add(k);
        setReads((arr) => [...arr, r]);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "chat_reads" }, (p: any) => {
        const mid = p.old?.message_id;
        if (!mid) return;
        setReads((arr) => arr.filter((r) => r.message_id !== mid));
      })
      .subscribe();

    // Polling fallback (every 5s) in case realtime hiccups.
    const poll = setInterval(async () => {
      if (cancelled) return;
      const { data } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(30);
      const fresh = ((data as Msg[]) || []).reverse();
      const newOnes = fresh.filter((m) => !msgIdsRef.current.has(m.id));
      if (newOnes.length) {
        newOnes.forEach((m) => msgIdsRef.current.add(m.id));
        setMsgs((arr) => [...arr, ...newOnes]);
        if (!openRef.current) setUnread((u) => u + newOnes.length);
        newOnes.forEach(handleIncoming);
      }
    }, 2500);

    // Poll chat_reads as a fallback so seen-receipts don't get stuck
    // if a realtime INSERT is dropped.
    const pollReads = setInterval(async () => {
      if (cancelled) return;
      const { data } = await supabase
        .from("chat_reads")
        .select("message_id,trainee_id,reader_name")
        .eq("workspace_id", ws);
      const rows = (data as Read[]) || [];
      const newKeys: string[] = [];
      for (const r of rows) {
        const k = `${r.message_id}:${r.trainee_id}`;
        if (!readKeysRef.current.has(k)) newKeys.push(k);
      }
      if (newKeys.length) {
        rows.forEach((r) => readKeysRef.current.add(`${r.message_id}:${r.trainee_id}`));
        setReads(rows);
      }
    }, 4000);

    return () => {
      cancelled = true;
      clearInterval(poll);
      clearInterval(pollReads);
      supabase.removeChannel(ch);
    };
  }, [isAdmin]);

  // Mark already-loaded PMs as seen so we don't pop them on first load.
  useEffect(() => {
    if (isAdmin || !traineeId) return;
    msgs.forEach((m) => {
      const pm = decodePM(m.body || "");
      if (pm && pm.traineeId === traineeId) seenPmRef.current.add(m.id);
    });
    // intentionally run once after initial load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, traineeId, msgs.length === 0]);

  useEffect(() => {
    if (open) {
      setUnread(0);
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      });
    }
  }, [open, msgs]);

  // Mark messages as read when this trainee opens (or receives in) the chat.
  useEffect(() => {
    if (!open || isAdmin || !traineeId) return;
    const toSend: { message_id: string; trainee_id: string; reader_name: string }[] = [];
    for (const m of msgs) {
      // skip own messages
      if (m.trainee_id === traineeId) continue;
      // skip PMs not addressed to me (they aren't in the public view anyway)
      const pm = decodePM(m.body || "");
      if (pm && pm.traineeId !== traineeId) continue;
      const key = `${m.id}:${traineeId}`;
      if (readKeysRef.current.has(key)) continue;
      if (sentReadsRef.current.has(key)) continue;
      sentReadsRef.current.add(key);
      toSend.push({ message_id: m.id, trainee_id: traineeId, reader_name: fullName });
    }
    if (toSend.length === 0) return;
    (async () => {
      const { error } = await supabase
        .from("chat_reads")
        .upsert(toSend.map((r) => ({ ...r, workspace_id: getWsId() })) as any, { onConflict: "workspace_id,message_id,trainee_id" });
      if (error) {
        console.error("[chat_reads upsert failed]", error, toSend);
        toSend.forEach((r) => sentReadsRef.current.delete(`${r.message_id}:${r.trainee_id}`));
      } else {
        // optimistic local insert in case realtime is slow
        toSend.forEach((r) => readKeysRef.current.add(`${r.message_id}:${r.trainee_id}`));
        setReads((arr) => [...arr, ...toSend]);
      }
    })();
  }, [open, msgs, isAdmin, traineeId, fullName]);

  const readsByMsg = useMemo(() => {
    const map: Record<string, Read[]> = {};
    for (const r of reads) (map[r.message_id] ||= []).push(r);
    return map;
  }, [reads]);
  const msgsById = useMemo(() => {
    const map: Record<string, Msg> = {};
    for (const m of msgs) map[m.id] = m;
    return map;
  }, [msgs]);
  const previewOf = (m: Msg): string => {
    const pm = decodePM(m.body || "");
    const inner = pm ? pm.text : (m.body || "");
    const re = decodeReply(inner);
    const text = re ? re.text : inner;
    return text || (m.image_url ? "📷 Photo" : "");
  };
  const firstName = (n: string) => (n || "").trim().split(/\s+/)[0] || n;

  // Trainee-side rules
  const mutedUntil = traineeId ? mutes[traineeId] : undefined;
  const mutedMsLeft = mutedUntil ? new Date(mutedUntil).getTime() - now : 0;
  const isMuted = !isAdmin && mutedMsLeft > 0;
  const canSend = !busy && (text.trim().length > 0 || pendingImage) && (isAdmin || !isMuted);

  const send = async () => {
    if (!canSend) return;
    setBusy(true);
    try {
      let image_url: string | null = null;
      if (pendingImage) image_url = await uploadImage("chat", pendingImage, "chat");
      let body = text.trim();
      if (replyingTo) body = encodeReply(replyingTo.id, body);
      const payload = {
        workspace_id: getWsId(),
        sender_type: isAdmin ? "coach" : "trainee",
        sender_name: isAdmin ? "COACH" : fullName,
        trainee_id: isAdmin ? null : traineeId,
        body,
        image_url,
      };
      const { data: inserted, error } = await supabase.from("chat_messages").insert(payload).select().single();
      if (error) throw error;
      if (inserted && !msgIdsRef.current.has((inserted as any).id)) {
        msgIdsRef.current.add((inserted as any).id);
        setMsgs((arr) => [...arr, inserted as Msg]);
      }
      setText("");
      setPendingImage(null);
      setReplyingTo(null);
    } catch (e: any) {
      alert(`Failed to send: ${e.message || e}`);
    } finally {
      setBusy(false);
    }
  };

  const muteTrainee = async (tid: string, minutes: number) => {
    const until = new Date(Date.now() + minutes * 60_000).toISOString();
    await supabase.from("chat_mutes").upsert({ workspace_id: getWsId(), trainee_id: tid, muted_until: until } as any, { onConflict: "workspace_id,trainee_id" });
  };
  const mutePermanent = async (tid: string) => {
    await supabase.from("chat_mutes").upsert({ workspace_id: getWsId(), trainee_id: tid, muted_until: PERMANENT_UNTIL } as any, { onConflict: "workspace_id,trainee_id" });
  };
  const unmuteTrainee = async (tid: string) => {
    await supabase.from("chat_mutes").delete().eq("workspace_id", getWsId()).eq("trainee_id", tid);
  };
  const muteAllPermanent = async () => {
    if (trainees.length === 0) return;
    const ws = getWsId();
    const rows = trainees.map((t) => ({ workspace_id: ws, trainee_id: t.id, muted_until: PERMANENT_UNTIL }));
    await supabase.from("chat_mutes").upsert(rows as any, { onConflict: "workspace_id,trainee_id" });
  };
  const unmuteAll = async () => {
    await supabase.from("chat_mutes").delete().eq("workspace_id", getWsId()).neq("trainee_id", "00000000-0000-0000-0000-000000000000");
  };
  const clearAllMessages = async () => {
    if (!confirm("Delete ALL chat messages for everyone? This cannot be undone.")) return;
    const { error } = await supabase
      .from("chat_messages")
      .delete()
      .eq("workspace_id", getWsId())
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (error) {
      alert(`Failed: ${error.message}`);
      return;
    }
    msgIdsRef.current = new Set();
    setMsgs([]);
  };
  const deleteMessage = async (id: string) => {
    if (!confirm("Delete this message?")) return;
    // optimistic
    msgIdsRef.current.delete(id);
    setMsgs((arr) => arr.filter((m) => m.id !== id));
    await supabase.from("chat_messages").delete().eq("workspace_id", getWsId()).eq("id", id);
  };

  const editMessage = async (m: Msg) => {
    // Preserve any PM/reply wrappers around the editable text portion.
    const pm = decodePM(m.body || "");
    const inner = pm ? pm.text : (m.body || "");
    const re = decodeReply(inner);
    const current = re ? re.text : inner;
    const next = window.prompt("Edit message:", current);
    if (next === null) return;
    const trimmed = next.trim();
    if (!trimmed) { alert("Message can't be empty. Delete it instead."); return; }
    if (trimmed === current) return;
    let newBody = trimmed;
    if (re) newBody = encodeReply(re.messageId, newBody);
    if (pm) newBody = encodePM(pm.traineeId, newBody);
    setMsgs((arr) => arr.map((x) => x.id === m.id ? { ...x, body: newBody } : x));
    const { error } = await supabase.from("chat_messages").update({ body: newBody }).eq("workspace_id", getWsId()).eq("id", m.id);
    if (error) alert(`Failed: ${error.message}`);
  };

  // Delete/edit ALL copies of a broadcast (one row per trainee shares created_at + body + image).
  const findBroadcastSiblings = (m: Msg) => {
    const pm = decodePM(m.body || "");
    if (!pm || !isBroadcastText(pm.text)) return [] as Msg[];
    const key = `${m.created_at}|${stripBcast(pm.text)}|${m.image_url ?? ""}`;
    return msgs.filter((x) => {
      const xpm = decodePM(x.body || "");
      if (!xpm || !isBroadcastText(xpm.text)) return false;
      return `${x.created_at}|${stripBcast(xpm.text)}|${x.image_url ?? ""}` === key;
    });
  };
  const deleteBroadcast = async (m: Msg) => {
    if (!confirm("Delete this broadcast for everyone?")) return;
    const siblings = findBroadcastSiblings(m);
    const ids = siblings.map((s) => s.id);
    ids.forEach((id) => msgIdsRef.current.delete(id));
    setMsgs((arr) => arr.filter((x) => !ids.includes(x.id)));
    if (ids.length) await supabase.from("chat_messages").delete().eq("workspace_id", getWsId()).in("id", ids);
  };
  const editBroadcast = async (m: Msg) => {
    const pm = decodePM(m.body || "");
    if (!pm) return;
    const current = stripBcast(pm.text);
    const next = window.prompt("Edit broadcast:", current);
    if (next === null) return;
    const trimmed = next.trim();
    if (!trimmed) { alert("Broadcast can't be empty. Delete it instead."); return; }
    if (trimmed === current) return;
    const siblings = findBroadcastSiblings(m);
    setMsgs((arr) => arr.map((x) => {
      const s = siblings.find((sib) => sib.id === x.id);
      if (!s) return x;
      const spm = decodePM(x.body || "");
      if (!spm) return x;
      return { ...x, body: encodePM(spm.traineeId, `${BCAST_MARK}${trimmed}`) };
    }));
    for (const s of siblings) {
      const spm = decodePM(s.body || "");
      if (!spm) continue;
      await supabase.from("chat_messages").update({ body: encodePM(spm.traineeId, `${BCAST_MARK}${trimmed}`) }).eq("workspace_id", getWsId()).eq("id", s.id);
    }
  };

  const sendPM = async () => {
    if (!pmTarget || !pmText.trim()) return;
    const payload = {
      workspace_id: getWsId(),
      sender_type: "coach",
      sender_name: "COACH",
      trainee_id: null,
      body: encodePM(pmTarget.id, pmText.trim()),
      image_url: null,
    };
    const { error } = await supabase.from("chat_messages").insert(payload);
    if (error) {
      alert(`Failed: ${error.message}`);
      return;
    }
    setPmText("");
    setPmTarget(null);
    setPmPicker(false);
  };

  const sendPMAll = async () => {
    const body = pmAllText.trim();
    if (!body || trainees.length === 0) return;
    setPmAllBusy(true);
    try {
      const ws = getWsId();
      const rows = trainees.map((t) => ({
        workspace_id: ws,
        sender_type: "coach",
        sender_name: "COACH",
        trainee_id: null,
        body: encodePM(t.id, `${BCAST_MARK}${body}`),
        image_url: null,
      }));
      const { error } = await supabase.from("chat_messages").insert(rows as any);
      if (error) throw error;
      setPmAllText("");
      setPmAllOpen(false);
    } catch (e: any) {
      alert(`Failed: ${e.message || e}`);
    } finally {
      setPmAllBusy(false);
    }
  };

  // Filter PMs out of the public transcript for non-recipients.
  const visibleMsgs = useMemo(() => {
    return msgs.filter((m) => {
      const pm = decodePM(m.body || "");
      if (!pm) return true;
      // Broadcasts (PM with [[BCAST]]) DO appear in the transcript as a card.
      // Admin sees all broadcasts once; trainees see the copy addressed to them.
      if (isBroadcastText(pm.text)) {
        if (isAdmin) {
          // De-dupe: since sendPMAll writes one PM per trainee with the same
          // body+timestamp, only keep the first per (created_at, stripped body).
          return true; // filtered below
        }
        return pm.traineeId === traineeId;
      }
      // Regular PMs never appear in the public chat transcript.
      return false;
    }).filter((m, idx, arr) => {
      if (!isAdmin) return true;
      const pm = decodePM(m.body || "");
      if (!pm || !isBroadcastText(pm.text)) return true;
      const key = `${m.created_at}|${stripBcast(pm.text)}|${m.image_url ?? ""}`;
      return arr.findIndex((x) => {
        const xpm = decodePM(x.body || "");
        if (!xpm || !isBroadcastText(xpm.text)) return false;
        return `${x.created_at}|${stripBcast(xpm.text)}|${x.image_url ?? ""}` === key;
      }) === idx;
    });
  }, [msgs, isAdmin, traineeId]);



  const activeMutedTrainees = useMemo(() => {
    return Object.entries(mutes)
      .filter(([, until]) => new Date(until).getTime() > now)
      .map(([tid, until]) => ({ tid, until }));
  }, [mutes, now]);

  // Fixed stacked chatheads at bottom-left. Public chat bubble sits above
  // the coach chat bubble (which is anchored at left:16, bottom:16).
  const BUBBLE_LEFT = 20;
  // Admin/coach panel also shows the CoachChatWidget at (20, 140), size 56. Stack above it.
  // Trainees only see this widget, so anchor it at the bottom.
  const BUBBLE_BOTTOM = isAdmin ? 140 + 56 + 12 : 16;
  const [coachOpen, setCoachOpen] = useState(false);
  useEffect(() => {
    const h = (e: Event) => setCoachOpen(!!(e as CustomEvent).detail);
    window.addEventListener("coachChatOpen", h as EventListener);
    return () => window.removeEventListener("coachChatOpen", h as EventListener);
  }, []);

  // Close chat panel when clicking anywhere outside it (but not while a modal is up).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (pmPicker || pmAllOpen || pmIncoming || lightbox) return;
      const t = e.target as Node | null;
      if (!t) return;
      if (panelRef.current?.contains(t)) return;
      if (bubbleRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, pmPicker, pmAllOpen, pmIncoming, lightbox]);
  const [, setViewportTick] = useState(0);
  useEffect(() => {
    const f = () => setViewportTick((t) => t + 1);
    window.addEventListener("resize", f);
    window.addEventListener("orientationchange", f);
    return () => {
      window.removeEventListener("resize", f);
      window.removeEventListener("orientationchange", f);
    };
  }, []);

  // Popup opens above the bubble, aligned to the left edge.
  const layout = useMemo(() => {
    const BUBBLE = isAdmin ? 56 : 40, GAP = 10, PAD = 8;
    const vw = typeof window === "undefined" ? 1024 : window.innerWidth;
    const vh = typeof window === "undefined" ? 768 : window.innerHeight;
    const popupW = Math.min(380, vw - PAD * 2);
    const popupH = Math.min(
      Math.round(vh * 0.7),
      vh - BUBBLE_BOTTOM - BUBBLE - GAP - PAD,
    );
    const popupLeft = BUBBLE_LEFT;
    const popupBottom = BUBBLE_BOTTOM + BUBBLE + GAP;
    return { popupLeft, popupBottom, popupH, popupW };
  }, [isAdmin, BUBBLE_BOTTOM]);

  return (
    <>
      {/* Floating bubble */}
      {toast && (
        <button
          onClick={() => { setToast(null); setOpen(true); }}
          style={{ left: BUBBLE_LEFT, bottom: BUBBLE_BOTTOM + 40 + 10 }}
          className="glass-panel fixed z-[82] flex max-w-[280px] items-start gap-2 p-3 text-left shadow-xl animate-in slide-in-from-bottom-2 fade-in"
          aria-label="New message"
        >
          {toast.image && (
            <StoredImage src={toast.image!} alt="" className="h-10 w-10 flex-none rounded object-cover" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold text-blue-700">{toast.from}</p>
            <p className="line-clamp-2 text-xs text-slate-800">{toast.text}</p>
          </div>
          <span
            role="button"
            aria-label="Dismiss"
            onClick={(e) => { e.stopPropagation(); setToast(null); }}
            className="ml-1 flex-none rounded p-0.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </span>
        </button>
      )}
      {!coachOpen && <button
        ref={bubbleRef}
        onClick={() => setOpen((o) => !o)}
        className={`chat-send-btn fixed z-[83] flex ${isAdmin ? "h-11 w-11" : "h-9 w-9"} cursor-pointer items-center justify-center rounded-full ring-2 ring-white/40 shadow-xl hover:brightness-110 hover:scale-105 transition`}
        style={{ left: BUBBLE_LEFT, bottom: BUBBLE_BOTTOM }}
        aria-label="Open chat"
        title="Open chat"
      >
        <MessageCircle className={isAdmin ? "h-5 w-5" : "h-4 w-4"} />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] rounded-full bg-red-600 px-1 text-xs font-bold ring-2 ring-white/70">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>}

      {open && !coachOpen && (
        <div
          ref={panelRef}
          style={{ left: layout.popupLeft, bottom: layout.popupBottom, width: layout.popupW, height: layout.popupH }}
          className="glass-panel fixed z-[81] flex flex-col overflow-hidden p-0"
        >
          <div
            className="chat-header-bar flex items-center justify-between px-3 py-2"
          >
            <p
              className="chat-header-title text-sm font-light tracking-[0.2em] uppercase whitespace-nowrap"
              style={{
                fontFamily: '"Barlow", ui-sans-serif, system-ui, sans-serif',
              }}
            >
              CHAT BOX
            </p>
            <div className="flex items-center gap-1.5">
              {isAdmin && (
                <button
                  onClick={() => { setPmPicker(true); setShowMore(false); }}
                  className="chat-header-btn inline-flex h-7 w-7 items-center justify-center rounded-full"
                  title="Private message a trainee"
                  aria-label="Private message a trainee"
                >
                  <MailPlus className="h-3.5 w-3.5" />
                </button>
              )}
              {isAdmin && (
                <button
                  onClick={() => { setPmAllOpen(true); setShowMore(false); }}
                  className="chat-header-btn inline-flex h-7 w-7 items-center justify-center rounded-full"
                  title="Send announcement to all trainees"
                  aria-label="PM all trainees"
                >
                  <Megaphone className="h-3.5 w-3.5" />
                </button>
              )}
              {isAdmin && (
                <div className="relative">
                  <button
                    onClick={() => setShowMore((s) => !s)}
                    className="chat-header-btn inline-flex h-7 w-7 items-center justify-center rounded-full"
                    title="More options"
                    aria-label="More options"
                  >
                    <MoreVertical className="h-3.5 w-3.5" />
                  </button>
                  {showMore && (
                    <div className="absolute right-0 top-full z-20 mt-2 w-80 overflow-hidden rounded-xl border border-white/10 bg-slate-900/95 text-slate-100 shadow-2xl backdrop-blur-xl ring-1 ring-black/5 animate-in fade-in slide-in-from-top-1">
                      {/* Global controls */}
                      <div className="px-3 pt-3 pb-2">
                        <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                          <span className="h-1 w-1 rounded-full bg-sky-400" />
                          Global controls
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {isAdmin && (
                            <button
                              onClick={() => { setTraineeChatEnabled(!traineeChatEnabled); }}
                              className={`group col-span-2 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition active:scale-[0.98] ${traineeChatEnabled ? "border-sky-400/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/15" : "border-slate-500/30 bg-slate-500/10 text-slate-300 hover:bg-slate-500/20"}`}
                              title={traineeChatEnabled ? "Chat is visible to trainees — click to hide" : "Chat is hidden from trainees — click to show"}
                            >
                              <span className="flex items-center gap-2">
                                {traineeChatEnabled ? <MessageSquare className="h-3.5 w-3.5" /> : <MessageSquareOff className="h-3.5 w-3.5" />}
                                Trainee chat
                              </span>
                              <span className={`inline-flex h-4 w-8 items-center rounded-full p-0.5 transition ${traineeChatEnabled ? "bg-sky-400/70" : "bg-slate-600/60"}`}>
                                <span className={`h-3 w-3 rounded-full bg-white shadow transition-transform ${traineeChatEnabled ? "translate-x-4" : "translate-x-0"}`} />
                              </span>
                            </button>
                          )}
                          <button
                            onClick={() => { muteAllPermanent(); setShowMore(false); }}
                            className="group flex flex-col items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-2 text-[10px] font-semibold text-slate-200 transition hover:border-amber-400/40 hover:bg-amber-400/10 hover:text-amber-200 active:scale-95"
                          >
                            <VolumeX className="h-4 w-4" />
                            Mute all
                          </button>
                          <button
                            onClick={() => { unmuteAll(); setShowMore(false); }}
                            className="group flex flex-col items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-2 text-[10px] font-semibold text-slate-200 transition hover:border-emerald-400/40 hover:bg-emerald-400/10 hover:text-emerald-200 active:scale-95"
                          >
                            <Volume2 className="h-4 w-4" />
                            Unmute all
                          </button>
                          <button
                            onClick={() => { clearAllMessages(); setShowMore(false); }}
                            className="group col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-red-500/20 bg-red-500/5 px-2 py-2 text-[10px] font-semibold text-red-300 transition hover:border-red-400/50 hover:bg-red-500/15 hover:text-red-200 active:scale-95"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Clear all
                          </button>
                        </div>
                      </div>

                      {/* Per trainee */}
                      <div className="border-t border-white/10 bg-black/20 px-3 pt-2.5 pb-2">
                        <div className="mb-2 flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                            <Users className="h-3 w-3" />
                            Per trainee
                            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] text-slate-300">{trainees.length}</span>
                          </div>
                        </div>
                        <div className="relative mb-2">
                          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                          <input
                            value={moreSearch}
                            onChange={(e) => setMoreSearch(e.target.value)}
                            placeholder="Search trainee…"
                            className="w-full rounded-md border border-white/10 bg-white/[0.04] py-1 pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400/40 focus:outline-none focus:ring-1 focus:ring-sky-400/30"
                          />
                        </div>
                        <div className="max-h-64 space-y-1.5 overflow-auto pr-1">
                          {trainees
                            .filter((t) => t.full_name.toLowerCase().includes(moreSearch.toLowerCase()))
                            .map((t) => {
                              const u = mutes[t.id];
                              const ms = u ? new Date(u).getTime() - now : 0;
                              const perm = u && new Date(u).getFullYear() > 9000;
                              const left = ms > 0 ? Math.ceil(ms / 60_000) : 0;
                              const isMuted = perm || left > 0;
                              return (
                                <div
                                  key={t.id}
                                  className={`rounded-lg border px-2 py-1.5 transition ${isMuted ? "border-red-500/30 bg-red-500/5" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"}`}
                                >
                                  <div className="mb-1 flex items-center justify-between gap-2">
                                    <span className="truncate text-xs font-semibold text-slate-100">{t.full_name}</span>
                                    {perm ? (
                                      <span className="inline-flex items-center gap-0.5 rounded-full bg-red-500/20 px-1.5 py-0.5 text-[9px] font-bold text-red-300">
                                        <InfinityIcon className="h-2.5 w-2.5" /> muted
                                      </span>
                                    ) : left > 0 ? (
                                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                                        <Clock className="h-2.5 w-2.5" /> {left}m
                                      </span>
                                    ) : (
                                      <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">active</span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button onClick={() => muteTrainee(t.id, 1)} className="flex-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-1 text-[10px] font-semibold text-slate-200 transition hover:border-amber-400/40 hover:bg-amber-400/10 hover:text-amber-200 active:scale-95">1m</button>
                                    <button onClick={() => muteTrainee(t.id, 2)} className="flex-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-1 text-[10px] font-semibold text-slate-200 transition hover:border-amber-400/40 hover:bg-amber-400/10 hover:text-amber-200 active:scale-95">2m</button>
                                    <button onClick={() => mutePermanent(t.id)} className="flex-1 rounded-md border border-red-500/20 bg-red-500/5 px-1.5 py-1 text-[10px] font-semibold text-red-300 transition hover:border-red-400/50 hover:bg-red-500/15 active:scale-95">∞</button>
                                    <button onClick={() => unmuteTrainee(t.id)} title="Unmute" className="rounded-md border border-white/10 bg-white/5 p-1 text-slate-200 transition hover:border-emerald-400/40 hover:bg-emerald-400/10 hover:text-emerald-200 active:scale-95">
                                      <Volume2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          {trainees.length === 0 && (
                            <p className="py-3 text-center text-xs text-slate-500">No trainees yet.</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <button onClick={() => setOpen(false)} aria-label="Close" className="chat-header-btn inline-flex h-7 w-7 items-center justify-center rounded-full ml-1">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            ref={scrollRef}
            className="chat-body-scroll flex-1 overflow-y-auto p-3 space-y-2"
          >
            {visibleMsgs.length === 0 && <p className="text-center text-xs text-muted-foreground">Be the first to say hi.</p>}
            {visibleMsgs.map((m) => {
              const mine =
                (isAdmin && m.sender_type === "coach") ||
                (!isAdmin && m.trainee_id && m.trainee_id === traineeId);
              const isCoach = m.sender_type === "coach";
              const senderColor = isCoach ? "#1d4ed8" : colorForName(m.sender_name);
              const pm = decodePM(m.body || "");
              const innerBody = pm ? pm.text : m.body;
              const isBcast = !!pm && isBroadcastText(pm.text);
              const bodyAfterBcast = isBcast ? stripBcast(pm!.text) : innerBody;
              const re = !isBcast ? decodeReply(innerBody || "") : null;
              const displayBody = re ? re.text : bodyAfterBcast;
              const repliedTo = re ? msgsById[re.messageId] : null;
              if (isBcast) {
                return (
                  <div key={m.id} id={`chat-msg-${m.id}`} className="w-full">
                    <div className="theme-invariant rounded-xl border-2 border-amber-400/70 bg-gradient-to-br from-amber-50 to-amber-100/60 p-3 shadow-sm">

                      <div className="mb-1 flex items-center gap-1.5 text-amber-800">
                        <Megaphone className="h-3.5 w-3.5" />
                        <span className="text-[10px] font-bold uppercase tracking-widest">Coach announcement</span>
                      </div>
                      {m.image_url && (
                        <button onClick={() => setLightbox(m.image_url!)} className="block">
                          <StoredImage src={m.image_url!} alt="" className="mb-1 max-h-40 rounded cursor-zoom-in" />
                        </button>
                      )}
                      {displayBody && (
                        <p className="whitespace-pre-wrap break-words text-sm font-medium text-amber-950">
                          {displayBody}
                        </p>
                      )}
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="text-[9px] uppercase tracking-wider text-amber-700">
                          — {m.sender_name} · {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </p>
                        {isAdmin && (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => editBroadcast(m)}
                              className="rounded p-1 text-amber-800 hover:bg-amber-200/60"
                              title="Edit broadcast"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => deleteBroadcast(m)}
                              className="rounded p-1 text-amber-800 hover:bg-amber-200/60 hover:text-destructive"
                              title="Delete broadcast"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                    </div>
                  </div>
                );
              }
              return (
                <div key={m.id} id={`chat-msg-${m.id}`} className={`flex flex-col rounded-md transition-shadow ${mine ? "items-end" : "items-start"}`}>
                  <span className="text-[10px] font-bold" style={{ color: senderColor }}>
                    {m.sender_name}{pm ? " · 📩 from management" : ""}
                  </span>
                  {re && (
                    <>
                      <div
                        onClick={() => {
                          if (!repliedTo) return;
                          const el = document.getElementById(`chat-msg-${repliedTo.id}`);
                          if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.add("ring-2","ring-yellow-400"); setTimeout(()=>el.classList.remove("ring-2","ring-yellow-400"),1500); }
                        }}
                        className={`chat-reply-preview max-w-[85%] cursor-pointer rounded-2xl px-3 py-1.5 text-sm shadow-sm ${mine ? "self-end" : "self-start"}`}
                        title="Jump to original"
                      >
                        <p className="whitespace-pre-wrap break-words opacity-80">
                          {repliedTo ? previewOf(repliedTo) : "(deleted)"}
                        </p>
                      </div>
                      <span className={`chat-meta mt-0.5 flex items-center gap-1 text-[10px] ${mine ? "self-end" : "self-start"}`}>
                        <CornerUpLeft className="h-2.5 w-2.5" />
                        {mine ? `You replied to ${repliedTo ? repliedTo.sender_name : "message"}` : `${m.sender_name} replied to ${repliedTo ? repliedTo.sender_name : "message"}`}
                      </span>
                    </>
                  )}
                  <div
                    className={`${re ? "mt-1" : ""} max-w-[85%] rounded-2xl px-3 py-1.5 text-sm backdrop-blur-md ${
                      mine
                        ? "chat-bubble-mine"
                        : isCoach
                          ? "chat-bubble-coach"
                          : "chat-bubble-other"
                    }`}
                  >
                    {m.image_url && (
                      <button onClick={() => setLightbox(m.image_url!)} className="block">
                        <StoredImage src={m.image_url!} alt="" className="mb-1 max-h-40 rounded cursor-zoom-in" />
                      </button>
                    )}
                    {displayBody && <p className="whitespace-pre-wrap break-words">{displayBody}</p>}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="chat-meta text-[9px]">
                      {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <button
                      onClick={() => setReplyingTo(m)}
                      className="chat-meta rounded p-0.5 hover:opacity-80"
                      title="Reply"
                    >
                      <CornerUpLeft className="h-3 w-3" />
                    </button>
                    {isAdmin && (
                      <button
                        onClick={() => deleteMessage(m.id)}
                        className="chat-meta rounded p-0.5 hover:text-destructive"
                        title="Delete message"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        onClick={() => editMessage(m)}
                        className="chat-meta rounded p-0.5 hover:opacity-80"
                        title="Edit message"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  {(() => {
                    const seers = (readsByMsg[m.id] || []).filter((r) => r.trainee_id !== m.trainee_id);
                    if (seers.length === 0) {
                      if (!mine) return null;
                      return (
                        <p className={`chat-meta mt-0.5 max-w-[85%] text-[9px] italic ${mine ? "text-right" : "text-left"}`}>
                          ✓ Sent
                        </p>
                      );
                    }
                    const names = seers.map((r) => firstName(r.reader_name));
                    const shown = names.slice(0, 6).join(", ");
                    const extra = names.length > 6 ? ` +${names.length - 6}` : "";
                    return (
                      <p
                        className={`chat-seen mt-0.5 max-w-[85%] text-[9px] italic ${mine ? "text-right" : "text-left"}`}
                        title={names.join(", ")}
                      >
                        ✓✓ Seen by {shown}{extra}
                      </p>
                    );
                  })()}
                </div>
              );
            })}
          </div>

          {isAdmin && activeMutedTrainees.length > 0 && (
            <div className="border-t bg-red-50 px-2 py-1 text-[10px] text-red-700">
              Muted: {activeMutedTrainees.length}
            </div>
          )}

          {!isAdmin && isMuted && (
            <div className="border-t bg-red-50 px-2 py-1 text-xs text-red-700 flex items-center gap-1">
              <VolumeX className="h-3 w-3" />
              {mutedUntil && new Date(mutedUntil).getFullYear() > 9000
                ? "You are muted by COACH."
                : `You are muted for ${Math.ceil(mutedMsLeft / 60_000)}m by COACH.`}
            </div>
          )}

          <div className="chat-composer-bar p-2 space-y-1">
            {replyingTo && (
              <div className="chat-reply-active flex items-start justify-between gap-2 rounded-md px-2 py-1 text-[11px]">
                <div className="min-w-0 flex-1">
                  <p className="chat-reply-active-label font-semibold">↩ Replying to {replyingTo.sender_name}</p>
                  <p className="line-clamp-1 opacity-80">{previewOf(replyingTo)}</p>
                </div>
                <button onClick={() => setReplyingTo(null)} className="chat-meta hover:opacity-80" title="Cancel reply">
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            <div className="flex items-end gap-1">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}

                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder={isAdmin ? "Message everyone…" : isMuted ? "You're muted" : "Type a message…"}
                rows={1}
                disabled={!isAdmin && isMuted}
                className="chat-input flex-1 resize-none rounded-md px-2 py-1 text-sm"
              />
              <button
                onClick={send}
                disabled={!canSend}
                className="chat-send-btn rounded-md p-2"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PM picker (admin) */}
      {isAdmin && pmPicker && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 backdrop-blur-md"
          style={{ background: "oklch(0.30 0.10 255 / 0.45)" }}
          onClick={() => { setPmPicker(false); setPmTarget(null); }}
        >
          <div className="glass-panel w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="title-display text-2xl">PM a trainee</h3>
              <button onClick={() => { setPmPicker(false); setPmTarget(null); }}><X className="h-4 w-4" /></button>
            </div>
            {!pmTarget ? (
              <div className="max-h-80 overflow-auto divide-y divide-white/30 rounded-md border border-white/40 bg-white/60 backdrop-blur-sm">
                {trainees.map((t) => {
                  const online = onlineIds.has(t.id);
                  return (
                    <button
                      key={t.id}
                      onClick={() => setPmTarget(t)}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-blue-50"
                    >
                      <span
                        title={online ? "Online" : "Offline"}
                        className={`inline-block h-2.5 w-2.5 rounded-full shrink-0 ${online ? "bg-emerald-500 ring-2 ring-emerald-200" : "bg-slate-300"}`}
                      />
                      <span>{t.full_name}</span>
                    </button>
                  );
                })}
                {trainees.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">No trainees yet.</p>}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">To: <span className="font-semibold text-foreground">{pmTarget.full_name}</span></p>
                <textarea
                  value={pmText}
                  onChange={(e) => setPmText(e.target.value)}
                  rows={4}
                  placeholder="Type your private message…"
                  className="w-full resize-none rounded-md border border-white/40 bg-white/80 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400/50"
                  autoFocus
                />
                <div className="flex justify-end gap-2">
                  <button onClick={() => setPmTarget(null)} className="rounded-md border border-white/50 bg-white/60 px-3 py-1 text-sm hover:bg-white">Back</button>
                  <button onClick={sendPM} disabled={!pmText.trim()} className="btn-glossy rounded-md px-4 py-1.5 text-sm font-semibold disabled:opacity-40">
                    Send PM
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Persistent coach broadcasts (trainee) — cover TU login area, dismissible only via I UNDERSTAND */}
      {!isAdmin && broadcasts.length > 0 && (
        <div
          className="fixed inset-0 z-[110] flex items-start justify-center overflow-y-auto p-4 sm:p-6 backdrop-blur-md"
          style={{ background: "oklch(0.20 0.08 255 / 0.55)" }}
        >
          <div className="glass-panel relative mt-4 w-full max-w-2xl p-6 sm:p-8 shadow-2xl ring-2 ring-amber-400/60">
            <div className="mb-3 flex items-center justify-center gap-2 text-amber-700">
              <Megaphone className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-[0.2em]">Coach announcement</span>
            </div>
            <h2 className="title-display mb-4 text-center text-3xl sm:text-4xl">Attention!</h2>
            {broadcasts[0].image && (
              <StoredImage src={broadcasts[0].image!} alt="" className="mx-auto mb-4 max-h-[45vh] rounded-lg shadow-lg" />
            )}
            <p className="whitespace-pre-wrap break-words rounded-lg glass-chip p-4 text-left text-base leading-relaxed sm:text-lg">
              {broadcasts[0].text}
            </p>
            <p className="mt-3 text-right text-xs text-muted-foreground">— {broadcasts[0].from}</p>
            <div className="mt-5 flex justify-center">
              <button
                onClick={() => {
                  const id = broadcasts[0].id;
                  ackedBcastRef.current.add(id);
                  saveAckedBcasts(ackedBcastRef.current);
                  setBroadcasts((b) => b.filter((x) => x.id !== id));
                }}
                className="btn-glossy rounded-md px-6 py-2.5 text-sm font-bold uppercase tracking-wider"
              >
                I understand
              </button>
            </div>
            {broadcasts.length > 1 && (
              <p className="mt-3 text-center text-[11px] text-muted-foreground">
                {broadcasts.length - 1} more announcement{broadcasts.length - 1 === 1 ? "" : "s"} after this
              </p>
            )}
          </div>
        </div>
      )}

      {/* Incoming PM popup (trainee) */}
      {pmIncoming && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 backdrop-blur-md"
          style={{ background: "oklch(0.30 0.10 255 / 0.45)" }}
          onClick={() => setPmIncoming(null)}
        >
          {/* PM to a single trainee → big card popup */}
          <div
            className="glass-panel relative w-[min(96vw,720px)] max-h-[86vh] rounded-3xl shadow-2xl ring-2 ring-blue-400/60 flex flex-col overflow-hidden p-6 sm:p-10"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setPmIncoming(null)}
              aria-label="Close"
              className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full glass-chip text-blue-700"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 className="title-display mb-1 text-center text-3xl sm:text-5xl leading-tight">PM from coach</h2>
            <p className="mb-5 text-center text-sm sm:text-base font-semibold uppercase tracking-widest text-blue-600">
              Just for you
            </p>
            {pmIncoming.image && (
              <StoredImage src={pmIncoming.image!} alt="" className="mx-auto mb-4 max-h-[32vh] rounded-lg shadow-lg" />
            )}
            <div className="flex-1 overflow-y-auto px-1">
              <p className="whitespace-pre-wrap break-words text-center text-lg sm:text-2xl font-medium leading-relaxed">
                {pmIncoming.text}
              </p>
            </div>
            <p className="mt-4 text-center text-xs text-muted-foreground">— {pmIncoming.from}</p>
            <div className="mt-4 flex justify-center">
              <button onClick={() => setPmIncoming(null)} className="btn-glossy rounded-full px-8 py-2.5 text-base font-semibold">
                Got it
              </button>
            </div>
          </div>

        </div>
      )}


      {/* PM ALL modal (admin) */}
      {isAdmin && pmAllOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 backdrop-blur-md"
          style={{ background: "oklch(0.30 0.10 255 / 0.45)" }}
          onClick={() => setPmAllOpen(false)}
        >
          <div className="glass-panel w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="title-display text-2xl">PM ALL Trainees</h3>
              <button onClick={() => setPmAllOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <p className="mb-2 text-xs text-muted-foreground">
              This sends an "Attention!" popup to every trainee ({trainees.length}).
            </p>
            <textarea
              value={pmAllText}
              onChange={(e) => setPmAllText(e.target.value)}
              rows={5}
              placeholder="Type your announcement…"
              className="w-full resize-none rounded-md border border-white/40 bg-white/80 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400/50"
              autoFocus
            />
            <div className="mt-3 flex justify-end gap-2">
              <button onClick={() => setPmAllOpen(false)} className="rounded-md border border-white/50 bg-white/60 px-3 py-1 text-sm hover:bg-white">Cancel</button>
              <button
                onClick={sendPMAll}
                disabled={!pmAllText.trim() || pmAllBusy || trainees.length === 0}
                className="btn-glossy rounded-md px-4 py-1.5 text-sm font-semibold disabled:opacity-40"
              >
                {pmAllBusy ? "Sending…" : `Send to ${trainees.length}`}
              </button>
            </div>
          </div>
        </div>
      )}
      <Lightbox src={lightbox} onClose={() => setLightbox(null)} />
    </>
  );
}
