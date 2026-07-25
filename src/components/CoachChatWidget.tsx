import { useEffect, useMemo, useRef, useState } from "react";
import { Users, Send, X, Image as ImageIcon, Trash2, Reply, Pencil, MoreVertical, Volume2, VolumeX, UserCog, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { uploadImage } from "@/lib/uploads";
import { Lightbox } from "@/components/Lightbox";
import { useServerFn } from "@tanstack/react-start";
import { renameCoachDisplayName } from "@/lib/coaches.functions";

type CMsg = {
  id: string;
  sender_key: string;
  sender_name: string;
  is_root: boolean;
  body: string;
  image_url: string | null;
  created_at: string;
  reply_to_id?: string | null;
  reply_snippet?: string | null;
  reply_sender?: string | null;
  edit_count?: number | null;
  edited_at?: string | null;
};

type MuteRow = { sender_key: string; muted_until: string };
type CoachRow = { user_id: string; display_name: string; username: string | null; is_root_admin: boolean };

const ROOT_NAME_LS = "coach_chat_root_name";

function colorForName(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360}, 70%, 40%)`;
}

/**
 * Private floating chat between coaches and the root admin.
 * Root: edit own display name, delete any, edit any own message unlimited,
 *       mute/unmute coaches, rename coaches, reply.
 * Coach: delete own only, edit own message once, reply.
 * Global across all workspaces (not workspace-scoped).
 */
export function CoachChatWidget({
  senderKey,
  senderName,
  isRoot,
}: {
  senderKey: string;
  senderName: string;
  isRoot: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<CMsg[]>([]);
  const [text, setText] = useState("");
  const pendingImage: File | null = null;
  const setPendingImage = (_: File | null) => { void _; };

  const [busy, setBusy] = useState(false);
  const [unread, setUnread] = useState(0);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<CMsg | null>(null);
  const [editing, setEditing] = useState<CMsg | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const [mutes, setMutes] = useState<Record<string, string>>({});
  const [coaches, setCoaches] = useState<CoachRow[]>([]);
  const [rootDisplayName, setRootDisplayName] = useState<string>(() => {
    if (typeof window === "undefined") return senderName;
    return localStorage.getItem(ROOT_NAME_LS) || senderName;
  });
  const [editingRootName, setEditingRootName] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const idsRef = useRef<Set<string>>(new Set());
  const openRef = useRef(open);
  useEffect(() => { openRef.current = open; }, [open]);
  const rename = useServerFn(renameCoachDisplayName);

  const effectiveName = isRoot ? (rootDisplayName || "ROOT ADMIN") : senderName;

  // Persist root display name locally
  useEffect(() => {
    if (isRoot && typeof window !== "undefined") {
      localStorage.setItem(ROOT_NAME_LS, rootDisplayName || "ROOT ADMIN");
    }
  }, [isRoot, rootDisplayName]);
  useEffect(() => {
    try { window.dispatchEvent(new CustomEvent("coachChatOpen", { detail: open })); } catch {}
    return () => {
      try { window.dispatchEvent(new CustomEvent("coachChatOpen", { detail: false })); } catch {}
    };
  }, [open]);
  const initRef = useRef(false);

  const playBeep = () => {
    try {
      const AC = (window.AudioContext || (window as any).webkitAudioContext);
      if (!AC) return;
      const ctx = new AC();
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine"; o.frequency.value = 720;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(t0); o.stop(t0 + 0.25);
      setTimeout(() => ctx.close(), 400);
    } catch {}
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("coach_chat_messages")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(300);
      if (cancelled) return;
      const list = (data as CMsg[]) || [];
      idsRef.current = new Set(list.map((m) => m.id));
      setMsgs(list);
      initRef.current = true;
    })();

    const ch = supabase
      .channel("coach-chat")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "coach_chat_messages" }, (p: any) => {
        const m = p.new as CMsg;
        if (idsRef.current.has(m.id)) return;
        idsRef.current.add(m.id);
        setMsgs((arr) => [...arr, m]);
        if (initRef.current && m.sender_key !== senderKey) {
          playBeep();
          if (!openRef.current) setUnread((u) => u + 1);
        }
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "coach_chat_messages" }, (p: any) => {
        const id = p.old?.id;
        if (!id) return;
        idsRef.current.delete(id);
        setMsgs((arr) => arr.filter((m) => m.id !== id));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "coach_chat_messages" }, (p: any) => {
        const m = p.new as CMsg;
        if (!m?.id) return;
        idsRef.current.add(m.id);
        setMsgs((arr) => {
          const idx = arr.findIndex((x) => x.id === m.id);
          if (idx === -1) return [...arr, m];
          const next = arr.slice(); next[idx] = m; return next;
        });
      })
      .subscribe();

    const poll = setInterval(async () => {
      if (cancelled) return;
      const { data } = await supabase
        .from("coach_chat_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40);
      const fresh = ((data as CMsg[]) || []).reverse();
      const newOnes = fresh.filter((m) => !idsRef.current.has(m.id));
      if (newOnes.length) {
        newOnes.forEach((m) => idsRef.current.add(m.id));
        setMsgs((arr) => [...arr, ...newOnes]);
        if (!openRef.current) setUnread((u) => u + newOnes.length);
      }
    }, 4000);

    return () => { cancelled = true; clearInterval(poll); supabase.removeChannel(ch); };
  }, [senderKey]);

  useEffect(() => {
    if (open) {
      setUnread(0);
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      });
    }
  }, [open, msgs]);

  // Load mutes + subscribe
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data } = await supabase.from("coach_chat_mutes").select("*");
      if (cancelled) return;
      const map: Record<string, string> = {};
      ((data as MuteRow[]) || []).forEach((r) => { map[r.sender_key] = r.muted_until; });
      setMutes(map);
    };
    load();
    const ch = supabase
      .channel("coach-chat-mutes")
      .on("postgres_changes", { event: "*", schema: "public", table: "coach_chat_mutes" }, load)
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(ch); };
  }, []);

  // Load coach roster (for root management panel)
  const loadCoaches = async () => {
    if (!isRoot) return;
    const { data } = await supabase
      .from("coach_profiles")
      .select("user_id,display_name,username,is_root_admin")
      .eq("is_root_admin", false)
      .order("display_name");
    setCoaches((data as CoachRow[]) || []);
  };

  const isMuted = (key: string) => {
    const u = mutes[key];
    return !!u && new Date(u).getTime() > Date.now();
  };
  const iAmMuted = isMuted(senderKey);

  const canSend = !busy && !iAmMuted && (text.trim().length > 0 || pendingImage);

  const send = async () => {
    if (!canSend) return;
    setBusy(true);
    try {
      if (editing) {
        // Edit path
        if (!isRoot && (editing.edit_count || 0) >= 1) {
          alert("Coaches can only edit a message once.");
          setEditing(null); return;
        }
        const newBody = text.trim();
        const { data: updated, error } = await supabase
          .from("coach_chat_messages")
          .update({
            body: newBody,
            edit_count: (editing.edit_count || 0) + 1,
            edited_at: new Date().toISOString(),
          } as any)
          .eq("id", editing.id)
          .select().single();
        if (error) throw error;
        setMsgs((arr) => arr.map((x) => x.id === editing.id ? (updated as CMsg) : x));
        setEditing(null); setText("");
        return;
      }
      let image_url: string | null = null;
      if (pendingImage) image_url = await uploadImage("chat", pendingImage, "coach");
      const payload: any = {
        sender_key: senderKey,
        sender_name: effectiveName,
        is_root: isRoot,
        body: text.trim(),
        image_url,
        reply_to_id: replyTo?.id || null,
        reply_snippet: replyTo ? (replyTo.body || (replyTo.image_url ? "📷 image" : "")).slice(0, 140) : null,
        reply_sender: replyTo?.sender_name || null,
      };
      const { data: inserted, error } = await supabase
        .from("coach_chat_messages").insert(payload).select().single();
      if (error) throw error;
      if (inserted && !idsRef.current.has((inserted as any).id)) {
        idsRef.current.add((inserted as any).id);
        setMsgs((arr) => [...arr, inserted as CMsg]);
      }
      setText(""); setPendingImage(null); setReplyTo(null);
    } catch (e: any) {
      alert(`Failed to send: ${e.message || e}`);
    } finally { setBusy(false); }
  };

  const startEdit = (m: CMsg) => {
    if (m.sender_key !== senderKey) return;
    if (!isRoot && (m.edit_count || 0) >= 1) {
      alert("You already edited this message. Coaches can edit only once.");
      return;
    }
    setEditing(m); setReplyTo(null); setText(m.body || "");
  };
  const cancelEdit = () => { setEditing(null); setText(""); };

  const deleteMsg = async (m: CMsg) => {
    if (!isRoot && m.sender_key !== senderKey) return;
    if (!confirm("Delete this message?")) return;
    idsRef.current.delete(m.id);
    setMsgs((arr) => arr.filter((x) => x.id !== m.id));
    const { error } = await supabase.from("coach_chat_messages").delete().eq("id", m.id);
    if (error) alert(`Failed to delete: ${error.message}`);
  };

  const clearAll = async () => {
    if (!isRoot) return;
    if (!confirm("Delete ALL coach chat messages? This cannot be undone.")) return;
    const { error } = await supabase.from("coach_chat_messages").delete().not("id", "is", null);
    if (error) { alert(`Failed: ${error.message}`); return; }
    idsRef.current.clear();
    setMsgs([]);
  };

  const muteCoach = async (key: string, minutes: number) => {
    if (!isRoot) return;
    const until = minutes >= 999999
      ? new Date("9999-12-31T00:00:00Z").toISOString()
      : new Date(Date.now() + minutes * 60_000).toISOString();
    const { error } = await supabase
      .from("coach_chat_mutes")
      .upsert({ sender_key: key, muted_until: until, updated_at: new Date().toISOString() } as any);
    if (error) alert(`Failed: ${error.message}`);
    else setMutes((m) => ({ ...m, [key]: until }));
  };
  const unmuteCoach = async (key: string) => {
    if (!isRoot) return;
    const { error } = await supabase.from("coach_chat_mutes").delete().eq("sender_key", key);
    if (error) alert(`Failed: ${error.message}`);
    else setMutes((m) => { const c = { ...m }; delete c[key]; return c; });
  };

  const renameCoach = async (c: CoachRow) => {
    const next = prompt(`Rename "${c.display_name}" to:`, c.display_name);
    if (!next || next.trim() === c.display_name) return;
    try {
      await rename({ data: { userId: c.user_id, displayName: next.trim(), adminPassword: "COACH123" } });
      await loadCoaches();
      alert("Coach renamed. They will see the new name after their next login.");
    } catch (e: any) { alert(`Failed: ${e.message || e}`); }
  };

  const canDelete = (m: CMsg) => isRoot || m.sender_key === senderKey;
  const canEdit = (m: CMsg) => m.sender_key === senderKey && (isRoot || (m.edit_count || 0) < 1);

  const bubblePos = useMemo(() => ({ left: 20, bottom: 140 }), []);
  const panelRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (showManage || lightbox) return;
      const t = e.target as Node | null;
      if (!t) return;
      if (panelRef.current?.contains(t)) return;
      if (bubbleRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, showManage, lightbox]);

  return (
    <>
      <button
          ref={bubbleRef}
          onClick={() => setOpen((o) => !o)}
          className="chat-send-btn fixed z-[83] flex h-11 w-11 cursor-pointer items-center justify-center rounded-full ring-2 ring-white/40 shadow-xl hover:brightness-110 hover:scale-105 transition"
          style={{
            left: bubblePos.left,
            bottom: bubblePos.bottom,
          }}
          aria-label="Open coach chat"
          title="Coach chat"
        >
          <Users className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[20px] rounded-full bg-red-600 px-1 text-xs font-bold ring-2 ring-white/70">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>

      {open && (
        <div
          ref={panelRef}
          className="glass-panel fixed z-[81] flex flex-col overflow-hidden p-0"
          style={{
            left: bubblePos.left,
            bottom: bubblePos.bottom + 72 + 10,
            width: "min(380px, calc(100vw - 32px))",
            height: "min(560px, calc(100vh - 160px))",
          }}
        >
          <div
            className="chat-header-bar flex items-center justify-between px-3 py-2"
          >
            <p
              className="chat-header-title text-base font-light tracking-[0.2em] uppercase"
              style={{ fontFamily: '"Barlow", ui-sans-serif, system-ui, sans-serif' }}
            >
              COACH CHAT{isRoot ? " • ROOT" : ""}
            </p>
            <div className="flex items-center gap-1">
              {isRoot && (
                <div className="relative">
                  <button
                    onClick={() => { setShowMore((s) => !s); if (!showMore) loadCoaches(); }}
                    className="chat-header-btn flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold"
                  >
                    <MoreVertical className="h-3 w-3" /> MORE
                  </button>
                  {showMore && (
                    <div className="absolute right-0 top-full z-10 mt-1 w-72 rounded-md border bg-popover text-popover-foreground shadow-xl">
                      <button
                        onClick={() => { clearAll(); setShowMore(false); }}
                        className="block w-full border-b px-2 py-1.5 text-left text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        🗑 Clear ALL messages
                      </button>
                      <button
                        onClick={() => { setShowManage(true); setShowMore(false); loadCoaches(); }}
                        className="flex w-full items-center gap-2 border-b px-2 py-1.5 text-left text-xs hover:bg-muted"
                      >
                        <UserCog className="h-3 w-3" /> Manage coaches (mute / rename)
                      </button>
                    </div>
                  )}
                </div>
              )}
              <button onClick={() => setOpen(false)} className="chat-header-btn inline-flex h-7 w-7 items-center justify-center rounded-full" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="chat-body-scroll flex-1 overflow-y-auto px-3 py-2 space-y-2 text-sm">
            {msgs.length === 0 && (
              <p className="chat-meta text-center text-xs pt-6">No messages yet. Say hi to your team.</p>
            )}
            {msgs.map((m) => {
              const mine = m.sender_key === senderKey;
              const hasReply = !!m.reply_to_id && (!!m.reply_snippet || !!m.reply_sender);
              return (
                <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`group max-w-[80%] flex flex-col ${mine ? "items-end" : "items-start"}`}>
                    {hasReply && (
                      <>
                        <div
                          className={`chat-reply-preview max-w-full rounded-2xl px-3 py-1.5 text-sm shadow-sm ${mine ? "self-end" : "self-start"}`}
                        >
                          <div className="whitespace-pre-wrap break-words opacity-80">{m.reply_snippet}</div>
                        </div>
                        <span className={`chat-meta mt-0.5 flex items-center gap-1 text-[10px] ${mine ? "self-end" : "self-start"}`}>
                          <Reply className="h-2.5 w-2.5" />
                          {mine ? `You replied to ${m.reply_sender || "message"}` : `${m.sender_name} replied to ${m.reply_sender || "message"}`}
                        </span>
                      </>
                    )}
                    <div
                      className={`${hasReply ? "mt-1" : ""} rounded-2xl px-3 py-1.5 backdrop-blur-md ${mine ? "chat-bubble-mine" : "chat-bubble-other"}`}
                    >
                    {!mine && (
                      <div className="text-[10px] font-bold flex items-center gap-1" style={{ color: colorForName(m.sender_name) }}>
                        {m.sender_name}
                        {m.is_root && isRoot && <span className="rounded bg-red-500 text-white px-1 text-[8px]">ROOT</span>}
                      </div>
                    )}
                    {m.body && <div className="whitespace-pre-wrap break-words">{m.body}</div>}
                    {m.image_url && (
                      <img
                        src={m.image_url}
                        alt="attachment"
                        onClick={() => setLightbox(m.image_url)}
                        className="mt-1 max-h-40 rounded cursor-pointer"
                      />
                    )}
                    <div className="flex items-center justify-end gap-2 mt-0.5">
                      <span className={`text-[9px] ${mine ? "opacity-80" : "chat-meta"}`}>
                        {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        {(m.edit_count || 0) > 0 && <span className="ml-1 italic opacity-80">edited</span>}
                      </span>
                      <button
                        onClick={() => { setReplyTo(m); setEditing(null); }}
                        className={`opacity-0 group-hover:opacity-100 transition-opacity ${mine ? "hover:opacity-100 opacity-80" : "chat-meta hover:opacity-90"}`}
                        title="Reply"
                      >
                        <Reply className="h-3 w-3" />
                      </button>
                      {canEdit(m) && (
                        <button
                          onClick={() => startEdit(m)}
                          className={`opacity-0 group-hover:opacity-100 transition-opacity ${mine ? "hover:opacity-100 opacity-80" : "chat-meta hover:opacity-90"}`}
                          title="Edit"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                      {canDelete(m) && (
                        <button
                          onClick={() => deleteMsg(m)}
                          className={`opacity-0 group-hover:opacity-100 transition-opacity ${mine ? "hover:opacity-100 opacity-80" : "chat-meta hover:text-destructive"}`}
                          title="Delete"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  </div>
                </div>
              );
            })}
          </div>

          {isRoot && (
            <div className="chat-composer-bar px-3 py-1.5 flex items-center gap-2 text-xs">
              <span className="chat-meta text-[10px] uppercase tracking-wider">Sending as</span>
              {editingRootName ? (
                <>
                  <input
                    autoFocus
                    value={rootDisplayName}
                    onChange={(e) => setRootDisplayName(e.target.value)}
                    onBlur={() => setEditingRootName(false)}
                    onKeyDown={(e) => { if (e.key === "Enter") setEditingRootName(false); }}
                    className="chat-input flex-1 rounded px-2 py-0.5 text-xs"
                  />
                  <button onClick={() => setEditingRootName(false)} className="text-primary" title="Save">
                    <Check className="h-3 w-3" />
                  </button>
                </>
              ) : (
                <>
                  <span className="font-bold text-primary">{effectiveName}</span>
                  <button onClick={() => setEditingRootName(true)} className="chat-meta hover:text-primary" title="Edit name">
                    <Pencil className="h-3 w-3" />
                  </button>
                </>
              )}
            </div>
          )}

          {replyTo && (
            <div className="chat-reply-active px-3 py-1.5 flex items-start gap-2 text-xs">
              <Reply className="chat-reply-active-label h-3 w-3 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="chat-reply-active-label font-semibold">Replying to {replyTo.sender_name}</div>
                <div className="truncate opacity-70">{replyTo.body || (replyTo.image_url ? "📷 image" : "")}</div>
              </div>
              <button onClick={() => setReplyTo(null)} className="chat-meta hover:text-destructive">
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
          {editing && (
            <div className="chat-composer-bar px-3 py-1.5 flex items-center gap-2 text-xs bg-amber-100/60">
              <Pencil className="h-3 w-3 text-amber-700" />
              <span className="flex-1 text-amber-800">Editing your message{!isRoot && " (once only)"}</span>
              <button onClick={cancelEdit} className="chat-meta hover:text-destructive">
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {iAmMuted && (
            <div className="chat-composer-bar px-3 py-1.5 text-xs text-red-700 bg-red-100/60">
              🔇 You are muted until {new Date(mutes[senderKey]).toLocaleString()}
            </div>
          )}

          <div className="chat-composer-bar p-2 flex items-end gap-1.5">

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
              }}
              placeholder={iAmMuted ? "You are muted" : editing ? "Edit your message…" : replyTo ? `Reply to ${replyTo.sender_name}…` : "Message coaches…"}
              disabled={iAmMuted}
              rows={1}
              className="chat-input flex-1 resize-none rounded-lg px-2.5 py-1.5 text-sm max-h-24"
            />
            <button
              onClick={send}
              disabled={!canSend}
              className="chat-send-btn rounded-lg px-3 py-1.5 shrink-0"
              title={editing ? "Save edit" : "Send"}
            >
              {editing ? <Check className="h-4 w-4" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </div>
      )}

      {showManage && isRoot && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/50 p-4" onClick={() => setShowManage(false)}>
          <div className="glass-panel w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="chat-header-bar flex items-center justify-between px-4 py-2">
              <span className="chat-header-title font-semibold text-sm uppercase tracking-wider">Manage coaches</span>
              <button onClick={() => setShowManage(false)} className="chat-header-btn inline-flex h-7 w-7 items-center justify-center rounded-full"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex-1 overflow-auto p-3 space-y-2">
              {coaches.length === 0 && <p className="text-xs text-muted-foreground text-center py-6">No coaches yet.</p>}
              {coaches.map((c) => {
                const muted = isMuted(c.user_id);
                const untilStr = muted ? new Date(mutes[c.user_id]).toLocaleString() : "";
                return (
                  <div key={c.user_id} className="rounded-lg border border-white/40 bg-white/60 p-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold truncate">{c.display_name}</div>
                        <div className="text-muted-foreground truncate">@{c.username}</div>
                      </div>
                      <button onClick={() => renameCoach(c)} className="rounded btn-glossy px-2 py-1 text-[11px]">
                        <Pencil className="inline h-3 w-3 mr-1" /> Rename
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {muted ? (
                        <span className="rounded bg-red-600/15 px-1.5 py-0.5 text-[10px] text-red-700">🔇 until {untilStr}</span>
                      ) : (
                        <span className="rounded bg-emerald-600/10 px-1.5 py-0.5 text-[10px] text-emerald-700">🔊 not muted</span>
                      )}
                      <button onClick={() => muteCoach(c.user_id, 5)} className="rounded border px-1.5 py-0.5 hover:bg-muted">5m</button>
                      <button onClick={() => muteCoach(c.user_id, 60)} className="rounded border px-1.5 py-0.5 hover:bg-muted">1h</button>
                      <button onClick={() => muteCoach(c.user_id, 60 * 24)} className="rounded border px-1.5 py-0.5 hover:bg-muted">1d</button>
                      <button onClick={() => muteCoach(c.user_id, 999999)} className="rounded border px-1.5 py-0.5 hover:bg-muted">∞</button>
                      <button onClick={() => unmuteCoach(c.user_id)} className="rounded border px-1.5 py-0.5 hover:bg-muted" title="Unmute">
                        <Volume2 className="inline h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {lightbox && <Lightbox src={lightbox} onClose={() => setLightbox(null)} />}
    </>
  );
}