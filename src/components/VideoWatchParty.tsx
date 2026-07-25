import { useEffect, useRef, useState, useCallback } from "react";
import {
  Send,
  Video as VideoIcon,
  Play,
  Pause,
  Rewind,
  FastForward,
  Trash2,
  CheckCircle2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getWsId } from "@/lib/workspace";
import { drivePreviewUrl, driveStreamUrl, extractDriveFileId } from "@/lib/attendance";

type Comment = {
  id: string;
  workspace_id: string;
  day: number;
  author_name: string;
  author_role: string;
  body: string;
  created_at: string;
};

type Session = {
  id: string;
  workspace_id: string;
  day: number;
  video_url: string;
  is_playing: boolean;
  anchor_position: number;
  anchor_time: string;
  ended: boolean;
};

function effectivePos(s: Session | null): number {
  if (!s) return 0;
  const anchor = Number(s.anchor_position) || 0;
  if (!s.is_playing) return anchor;
  const drift = (Date.now() - new Date(s.anchor_time).getTime()) / 1000;
  return Math.max(0, anchor + drift);
}

function fmtTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function VideoWatchParty({
  videoUrl,
  day,
  authorName,
  authorRole = "trainee",
  title,
  mode = "trainee",
  onEnded,
}: {
  videoUrl: string;
  day: number;
  authorName: string;
  authorRole?: "trainee" | "coach";
  title?: string;
  mode?: "trainee" | "coach";
  onEnded?: () => void;
}) {
  const fileId = extractDriveFileId(videoUrl);
  const previewUrl = fileId ? drivePreviewUrl(fileId) : "";
  const [comments, setComments] = useState<Comment[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const ws = getWsId();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoRetry, setVideoRetry] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [coachMuted, setCoachMuted] = useState(true);
  // Trainees start muted so the browser lets us autoplay immediately —
  // no "tap to join" gate needed. Tapping the overlay just unmutes.
  const [traineeMuted, setTraineeMuted] = useState(true);
  const [nowTick, setNowTick] = useState(0);
  const automaticRetries = useRef(0);
  const lastForcedSync = useRef(0);
  const isCoach = mode === "coach";
  // Drive's own iframe preview hits an anonymous-viewer limit ("Sign in to
  // continue"), so default everyone to the proxy stream. The Drive player
  // stays available as a manual fallback from the error UI.
  const [useDrivePreview, setUseDrivePreview] = useState(false);
  const isActuallyEnded = !!session?.ended && !session?.is_playing;
  useEffect(() => {
    const i = setInterval(() => setNowTick((n) => n + 1), 500);
    return () => clearInterval(i);
  }, []);

  useEffect(() => {
    setVideoError(false);
    setVideoReady(false);
    setVideoPlaying(false);
    setDuration(0);
    setUseDrivePreview(false);
    automaticRetries.current = 0;
    lastForcedSync.current = 0;
  }, [fileId, isCoach]);

  // Load + subscribe to session state
  useEffect(() => {
    if (!fileId) return;
    let alive = true;
    (async () => {
      const { data } = await supabase
        .from("video_sessions")
        .select("*")
        .eq("workspace_id", ws)
        .eq("day", day)
        .maybeSingle();
      if (!alive) return;
      setSession((data as Session) || null);
      setSessionLoaded(true);
    })();
    const ch = supabase
      .channel(`video_sessions:${ws}:${day}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "video_sessions", filter: `workspace_id=eq.${ws}` },
        (payload: any) => {
          const row = (payload.new || payload.old) as Session | null;
          if (!row || row.day !== day) return;
          if (payload.eventType === "DELETE") setSession(null);
          else setSession(row as Session);
        },
      )
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(ch);
    };
  }, [ws, day, fileId]);

  // Auto-create the session the first time somebody loads on a video day.
  // This satisfies "video will automatically play at start time" — the very
  // first client to reach the dashboard on/after the scheduled start creates
  // the row with is_playing=true.
  useEffect(() => {
    if (!fileId || !sessionLoaded || session) return;
    (async () => {
      await supabase
        .from("video_sessions")
        .upsert(
          {
            workspace_id: ws,
            day,
            video_url: videoUrl,
            is_playing: true,
            anchor_position: 0,
            anchor_time: new Date().toISOString(),
            ended: false,
          } as any,
          { onConflict: "workspace_id,day" },
        );
    })();
  }, [fileId, sessionLoaded, session, ws, day, videoUrl]);

  // Recover from stale/accidental finished states. The HTML video element can
  // emit "ended" when Drive/proxy streaming fails; only the explicit Finish
  // button should hide the trainee player.
  useEffect(() => {
    if (!session || !fileId) return;
    const currentUrl = videoUrl.trim();
    const storedFileId = extractDriveFileId(session.video_url || "");
    const patch: Partial<Session> = {};
    // Only treat this as a NEW video when the underlying Drive file id
    // actually changes. Comparing the raw URL string was resetting
    // anchor_position to 0 on every reload whenever the stored URL had
    // any cosmetic difference (trailing slash, query params, etc.) —
    // which made the "live" video restart from the beginning.
    if (storedFileId && storedFileId !== fileId) {
      patch.video_url = currentUrl;
      patch.anchor_position = 0;
      patch.anchor_time = new Date().toISOString();
      patch.is_playing = true;
      patch.ended = false;
    } else if (session.video_url !== currentUrl) {
      // Same file, cosmetic URL diff — just refresh the string, keep the
      // live playback position untouched.
      patch.video_url = currentUrl;
    } else if (session.ended && session.is_playing) {
      patch.ended = false;
    }
    if (Object.keys(patch).length) {
      setSession({ ...session, ...patch });
      supabase.from("video_sessions").update(patch as any).eq("id", session.id).then(() => {});
    }
  }, [session, fileId, videoUrl]);

  const startLocalPreview = useCallback(() => {
    const v = videoRef.current;
    if (!v || !session || isActuallyEnded || videoError) return;
    const target = effectivePos(session);
    if (Number.isFinite(target) && Math.abs(v.currentTime - target) > 1) {
      try { v.currentTime = target; } catch {}
    }
    if (isCoach) v.muted = coachMuted;
    v.play().catch(() => setVideoPlaying(false));
  }, [session, isActuallyEnded, videoError, isCoach, coachMuted]);

  // Sync the underlying <video> element to server state each tick.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !session || isActuallyEnded || videoError) return;
    // Trainees now get native controls — don't force-sync their playhead
    // to the coach's live position or the video looks glitchy.
    if (!isCoach) return;
    const target = effectivePos(session);
    const drift = Math.abs(v.currentTime - target);
    const now = Date.now();
    // Don't seek every half-second: repeated range seeks can make large Drive
    // videos look frozen. Correct only meaningful drift, and throttle it.
    // BUT: on first mount the <video> sits at currentTime=0 while the live
    // position is far ahead — that initial jump must NOT be throttled or the
    // viewer sees the video restart from the beginning for a few seconds
    // before catching up.
    const isInitialCatchup = v.currentTime < 1 && target > 2;
    if (drift > 3 && (isInitialCatchup || now - lastForcedSync.current > 2500)) {
      lastForcedSync.current = now;
      try { v.currentTime = target; } catch {}
    }
    if (session.is_playing && v.paused) {
      v.play().catch(() => {});
    } else if (!session.is_playing && !v.paused) {
      v.pause();
    }
  }, [session, videoError, nowTick, isCoach]);

  const retryVideo = useCallback(() => {
    setVideoError(false);
    setVideoReady(false);
    setVideoRetry((n) => n + 1);
  }, []);

  // Coach controls
  const updateSession = useCallback(
    async (patch: Partial<Session>) => {
      if (!session) return;
      const merged = { ...session, ...patch };
      setSession(merged);
      await supabase.from("video_sessions").update(patch as any).eq("id", session.id);
    },
    [session],
  );

  const togglePlay = useCallback(async () => {
    if (!session) return;
    if (session.is_playing) {
      const pos = effectivePos(session);
      await updateSession({
        is_playing: false,
        anchor_position: pos,
        anchor_time: new Date().toISOString(),
      } as any);
    } else {
      await updateSession({
        is_playing: true,
        ended: false,
        anchor_time: new Date().toISOString(),
      } as any);
      window.setTimeout(startLocalPreview, 0);
    }
  }, [session, updateSession, startLocalPreview]);

  const restartVideo = useCallback(async () => {
    if (!session) return;
    await updateSession({
      is_playing: true,
      ended: false,
      anchor_position: 0,
      anchor_time: new Date().toISOString(),
    } as any);
    const v = videoRef.current;
    if (v) {
      try { v.currentTime = 0; } catch {}
      v.play().catch(() => {});
    }
  }, [session, updateSession]);

  const seekTo = useCallback(
    async (pos: number) => {
      if (!session) return;
      const clamped = Math.max(0, duration ? Math.min(pos, duration) : pos);
      await updateSession({
        anchor_position: clamped,
        anchor_time: new Date().toISOString(),
      } as any);
    },
    [session, updateSession, duration],
  );

  const finish = useCallback(async () => {
    if (!session) return;
    if (!confirm("Finish the video? Trainees will no longer see the player.")) return;
    await updateSession({ is_playing: false, ended: true } as any);
    onEnded?.();
  }, [session, updateSession, onEnded]);

  const deleteComment = useCallback(
    async (id: string) => {
      setComments((cur) => cur.filter((c) => c.id !== id));
      await supabase.from("video_comments").delete().eq("id", id);
    },
    [],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase
        .from("video_comments")
        .select("*")
        .eq("workspace_id", ws)
        .eq("day", day)
        .order("created_at", { ascending: true })
        .limit(500);
      if (alive && data) setComments(data as Comment[]);
    })();
    const ch = supabase
      .channel(`video_comments:${ws}:${day}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "video_comments", filter: `workspace_id=eq.${ws}` },
        (payload: any) => {
          const row = (payload.new || payload.old) as Comment | null;
          if (!row || row.day !== day) return;
          if (payload.eventType === "DELETE") {
            setComments((cur) => cur.filter((c) => c.id !== row.id));
          } else if (payload.eventType === "INSERT") {
            setComments((cur) => (cur.some((c) => c.id === row.id) ? cur : [...cur, row]));
          }
        },
      )
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(ch);
    };
  }, [ws, day]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [comments.length]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    const optimistic: Comment = {
      id: `tmp-${Date.now()}`,
      workspace_id: ws,
      day,
      author_name: authorName || (authorRole === "coach" ? "Coach" : "Trainee"),
      author_role: authorRole,
      body,
      created_at: new Date().toISOString(),
    };
    setComments((cur) => [...cur, optimistic]);
    setDraft("");
    const { data, error } = await supabase
      .from("video_comments")
      .insert({
        workspace_id: ws,
        day,
        author_name: optimistic.author_name,
        author_role: authorRole,
        body,
      })
      .select()
      .single();
    if (!error && data) {
      setComments((cur) => cur.map((c) => (c.id === optimistic.id ? (data as Comment) : c)));
    }
    setSending(false);
  };

  if (!fileId) {
    return (
      <div className="glass-card p-4 border border-destructive/40">
        <div className="text-sm font-semibold text-destructive">Invalid video URL</div>
        <div className="text-xs text-muted-foreground mt-1 break-all">{videoUrl}</div>
      </div>
    );
  }

  // Trainee hides everything only after the coach explicitly finishes it.
  if (mode === "trainee" && isActuallyEnded) return null;

  const pos = effectivePos(session);
  const liveStatus = isActuallyEnded
    ? "Finished"
    : session?.is_playing
      ? "Live now"
      : session
        ? "Paused"
        : "Starting";
  const audienceStatus = isActuallyEnded
    ? "Trainees no longer see the player"
    : session?.is_playing
      ? "Trainees can see the player"
      : session
        ? "Trainees see the player paused"
        : "Preparing trainee player";
  const fmt = (n: number) => {
    if (!isFinite(n) || n < 0) n = 0;
    const m = Math.floor(n / 60);
    const s = Math.floor(n % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="glass-card overflow-hidden shadow-sm border border-white/40">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-white/40 bg-[image:var(--gradient-primary)]">
        <VideoIcon className="h-4 w-4 text-primary-foreground" />
        <div className="text-sm font-bold text-primary-foreground tracking-wide">
          {title || `Day ${day} — Watch together`}
        </div>
        <div className="ml-auto rounded-full bg-primary-foreground/15 px-2 py-0.5 text-[10px] uppercase font-semibold text-primary-foreground">
          {liveStatus}
        </div>
      </div>

      <div className="relative w-full bg-black" style={{ paddingTop: "56.25%" }}>
        {useDrivePreview && !isCoach ? (
          <iframe
            key={`${fileId}-preview`}
            src={previewUrl}
            className="absolute inset-0 h-full w-full border-0"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            title={title || `Day ${day} video`}
          />
        ) : videoError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black px-5 text-center text-white">
            <VideoIcon className="h-10 w-10 opacity-80" />
            <div className="text-sm font-bold uppercase tracking-wide">Video stream is reconnecting</div>
            <div className="max-w-md text-xs leading-relaxed text-white/80">
              The app video stream is having trouble. You can switch to the Google Drive player.
            </div>
            {!isCoach && (
              <button
                type="button"
                onClick={() => setUseDrivePreview(true)}
                className="mt-1 rounded-md bg-white px-3 py-1.5 text-xs font-bold text-black"
              >
                Open Drive player
              </button>
            )}
            <button
              type="button"
              onClick={retryVideo}
              className="rounded-md border border-white/40 px-3 py-1.5 text-xs font-bold text-white"
            >
              Retry video
            </button>
          </div>
        ) : (
          <>
            <video
              key={`${fileId}-${videoRetry}`}
              ref={videoRef}
              src={`${driveStreamUrl(fileId)}&retry=${videoRetry}`}
              className="absolute inset-0 h-full w-full"
              playsInline
              preload="auto"
              // Coaches keep the muted-preview behavior. Trainees get full
              // native controls (play/pause/seek) and start muted so the
              // browser allows autoplay without a tap.
              muted={isCoach ? coachMuted : traineeMuted}
              autoPlay
              controls={!isCoach}
              onLoadedMetadata={(e) => {
                setDuration(e.currentTarget.duration || 0);
                setVideoReady(true);
                // Seek to the LIVE position before playing, for both coach
                // and trainee. Without this, the element defaults to
                // currentTime=0 and the viewer sees the video restart from
                // the beginning on every reload.
                const el = e.currentTarget;
                if (session) {
                  const target = effectivePos(session);
                  if (Number.isFinite(target) && target > 0.5) {
                    try { el.currentTime = target; } catch {}
                  }
                }
                if (session?.is_playing) {
                  el.play().catch(() => {});
                }
              }}
              onCanPlay={() => setVideoReady(true)}
              onPlaying={() => { setVideoReady(true); setVideoPlaying(true); }}
              onPause={() => setVideoPlaying(false)}
              onWaiting={() => { setVideoReady(false); setVideoPlaying(false); }}
              onStalled={() => {
                setVideoReady(false);
              }}
              onError={() => {
                if (automaticRetries.current < 3) {
                  automaticRetries.current += 1;
                  window.setTimeout(retryVideo, 600);
                  return;
                }
                setVideoError(true);
              }}
              onEnded={() => {}}
            />
            {isCoach && (
              <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[calc(100%-1.5rem)] rounded-md bg-black/75 px-3 py-2 text-white shadow-sm">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
                  <span className={`h-2 w-2 rounded-full ${session?.is_playing && !isActuallyEnded && videoPlaying ? "bg-emerald-400" : "bg-amber-300"}`} />
                  {liveStatus}
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-white/85">
                  {audienceStatus} · Live position {fmt(pos)} / {fmt(duration)} · {videoPlaying ? "preview playing" : videoReady ? "preview paused" : "loading video frame"}
                </div>
              </div>
            )}
            {isCoach && session?.is_playing && !videoPlaying && !videoError && (
              <button
                type="button"
                onClick={startLocalPreview}
                className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/45 text-white"
              >
                <Play className="h-10 w-10" />
                <div className="text-sm font-bold uppercase tracking-wide">Start live preview</div>
                <div className="max-w-sm text-center text-[11px] opacity-85">
                  This only starts your admin screen. Trainees stay synchronized to the live position.
                </div>
              </button>
            )}
          </>
        )}
        {/* Trainee unmute hint — video is autoplaying muted; native
            controls also let them unmute directly. */}
        {!isCoach && traineeMuted && !videoError && !useDrivePreview && (
          <button
            type="button"
            onClick={() => {
              setTraineeMuted(false);
              const v = videoRef.current;
              if (v) { v.muted = false; v.play().catch(() => {}); }
            }}
            className="absolute right-3 top-3 z-30 inline-flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 text-white shadow-md hover:bg-black/80"
          >
            <VolumeX className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Tap for sound</span>
          </button>
        )}
      </div>

      {isCoach && !videoError && !isActuallyEnded && (
        <div className="border-b border-white/40 bg-muted/40 px-3 py-2 flex flex-wrap items-center gap-2">
          <button
            onClick={togglePlay}
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
          >
            {session?.is_playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {session?.is_playing ? "Pause" : "Play"}
          </button>
          <button
            onClick={() => seekTo(pos - 10)}
            className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs font-semibold"
          >
            <Rewind className="h-3.5 w-3.5" /> −10s
          </button>
          <button
            onClick={() => seekTo(pos + 10)}
            className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs font-semibold"
          >
            <FastForward className="h-3.5 w-3.5" /> +10s
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !coachMuted;
              setCoachMuted(next);
              const v = videoRef.current;
              if (v) v.muted = next;
            }}
            className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs font-semibold"
          >
            {coachMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            {coachMuted ? "Unmute admin" : "Mute admin"}
          </button>
          <div className="text-[11px] font-mono text-muted-foreground shrink-0">
            {fmt(pos)} / {fmt(duration)}
          </div>
          <div className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800">
            {audienceStatus}
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            value={Math.min(pos, duration || pos)}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="flex-1 min-w-[120px]"
          />
          <button
            onClick={finish}
            className="ml-auto inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Finish video
          </button>
        </div>
      )}
      {isCoach && isActuallyEnded && (
        <div className="border-b border-white/40 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 flex items-center gap-3">
          <span>Video is marked finished. Trainees no longer see the player.</span>
          <button
            type="button"
            onClick={restartVideo}
            className="ml-auto inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground"
          >
            <Play className="h-3.5 w-3.5" /> Restart live video
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[1fr_320px] md:h-72">
        <div className="hidden md:flex items-center justify-center px-4 py-3 text-xs bg-muted/30 border-r border-white/40">
          <div className="max-w-sm text-left space-y-2 text-foreground/80 leading-relaxed">
            <div className="font-bold text-sm text-foreground">
              Your coach can't host a meeting today
            </div>
            <p>
              Take your time watching the previous video recording before you start working.
            </p>
            <ul className="list-disc pl-4 space-y-1">
              <li>Your coach can see who is watching and who isn't.</li>
              <li>You can <span className="font-semibold">play, pause, rewind, and fast-forward</span> at your own pace.</li>
              <li>Use the comment section on the right if you have any questions — everyone can answer you.</li>
            </ul>
          </div>
        </div>
        <div className="flex flex-col min-h-[280px] md:min-h-0">
          <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground border-b border-white/40 bg-muted/30">
            Live comments
          </div>
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 text-sm">
            {comments.length === 0 && (
              <div className="text-xs text-muted-foreground italic text-center py-6">
                No comments yet. Be the first to ask a question.
              </div>
            )}
            {comments.map((c) => (
              <div key={c.id} className="leading-snug">
                <span
                  className={`font-semibold ${c.author_role === "coach" ? "text-primary" : "text-foreground"}`}
                >
                  {c.author_name}
                </span>
                {c.author_role === "coach" && (
                  <span className="ml-1 rounded bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary-foreground">
                    Coach
                  </span>
                )}
                <span className="ml-2 text-[10px] text-muted-foreground">{fmtTime(c.created_at)}</span>
                {isCoach && !c.id.startsWith("tmp-") && (
                  <button
                    onClick={() => deleteComment(c.id)}
                    className="ml-2 text-[10px] text-red-600 hover:text-red-700 inline-flex items-center gap-0.5"
                    title="Delete comment"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
                <div className="text-sm text-foreground whitespace-pre-wrap break-words">{c.body}</div>
              </div>
            ))}
          </div>
          <div className="p-2 border-t border-white/40 flex gap-2 bg-background/60">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="Ask a question…"
              className="flex-1 min-w-0 rounded-md border bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary/40"
            />
            <button
              onClick={send}
              disabled={!draft.trim() || sending}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" /> Send
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}