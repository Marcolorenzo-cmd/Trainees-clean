import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X, CheckCircle2, XCircle, AlertTriangle, Lightbulb, Ban, Sparkles, MessageSquare } from "lucide-react";

type Pair = { do?: string; dont?: string; tip?: string; tipDont?: string; example?: string; exampleDont?: string };

const CORE: Pair[] = [
  {
    do: "Keep the NO ANSWER tab with EMPTY MESSAGE",
    dont: "Responding to RU's CHAT MESSAGE more than 5 minutes",
  },
  {
    do: "One OPEN-ENDED QUESTION per CHAT MESSAGE",
    dont: "MESSAGE TOO SHORT · Sending GENERIC MESSAGE/QUESTION",
    example:
      "Hello Mateo. I'm doing well, thank you! Just taking a moment to enjoy this beautiful weather. What's something that made you smile today?",
    exampleDont: "Hello Mateo. I am good. How about you?",
  },
  {
    do: "Send a CHAT MESSAGE to all ONLINE / OFFLINE RUs daily",
    dont: "Sending MULTIPLE MESSAGES to OFFLINE RUs",
  },
  {
    do: "Send a FOLLOW-UP MESSAGE only ONCE, after 20 minutes",
    dont: "Sending SPAM MESSAGES",
    tip: "At most 2 messages from TU's end — not every 20 minutes (looks spammy).",
    tipDont: "Do not send the SAME message to different RUs, or successive messages under 20 minutes apart.",
  },
  {
    do: "CONTENT MEDIA (photo, video, virtual gift, sticker, audio, exclusive post) must ALWAYS be followed by a PROVOCATIVE MESSAGE",
    dont: "Sending MULTIPLE PHOTOS in one chat · Sending SEXY PHOTOS in chat",
    tip: "Always provoke/attract the RU to open the media to earn revenue.",
    tipDont: "When RU asks for SEXY PHOTOS, transfer to MAIL.",
  },
  {
    do: "Send a MAIL REMINDER in chat after sending MAIL to RU",
    dont: "MAIL REMINDER is NOT a follow-up message",
    tip: "If RU is ONLINE and not responding to your live conversation today, you may send MAIL after 30 minutes.",
  },
];

const FORBIDDEN_WORDS = [
  "Email", "Gmail", "TikTok", "Facebook", "Instagram", "WeChat",
  "Telegram", "Snapchat", "WhatsApp", "Friendster", "Threads",
  "X / Twitter", "Viber", "Talkytimes",
  "Details about the platform",
  "Saying 'yes' that TU is paying on the site",
  "Agreeing about meet-ups",
  "Agreeing about exchanging outside info",
  "Topics about money",
];

const DONTS_LIST = [
  "Do not stop sending mails to ALL RUs with 2-mail limit available — the more the better, mails are profitable.",
  "Do not stop messaging ALL Offline & Online RUs with 2+ chat limits.",
  "Do not be pushy asking RU to open paid media and mail you sent.",
  "Do not send low-quality messages (no questions, common/boring ones).",
  "Do not send media to unresponsive RUs.",
  "Do not just send paid media and mail without timing.",
  "Do not agree about meet-ups or exchanging personal/outside info.",
  "Do not ask common/boring questions.",
  "Do not keep RU waiting more than 5 minutes.",
  "Do not initiate sexting — RU must initiate; you just go with the flow.",
  "Do not ask for Virtual Gift too much or repeatedly.",
  "Do not repeat the same mistake — you will be removed if it happens.",
  "Do not overlook corrections — take them positively and improve.",
  "Do not leave RU when logging out — ask for next communication and give a heads up.",
  "Do not do tasks when your log-out time is near — do basic tasks in the first hour.",
  "Do not make RU feel unworthy or uninteresting.",
  "Do not post scenery or food in newsfeed.",
  "Do not send the same message to 2+ RUs in chat or mail.",
  "Do not spam RU — their working limit is not free.",
];

const OBJECTIONS = [
  {
    q: "Are you paying here just to communicate with me?",
    a: "No, it's free for ladies. (stick to your answer — never say yes or agree with RU)",
  },
  {
    q: "But are you willing to pay just to communicate with me?",
    a: "First of all, as I said, I'm not paying here — but if that happens, why not? Though a pretty woman like me doesn't have to pay lol!",
  },
  {
    q: "RU wants to move to another platform",
    a: "I don't have any other platforms — I deleted them, too toxic for me. I'm a private person; lucky you found me here, and now we have a good connection.",
  },
  {
    q: "RU asks for TU's real name",
    a: "Use a unique, uncommon, non-searchable last name that fits TU's nationality. e.g. instead of MARRY LOPEZ → MARRY LOPAZI.",
  },
  {
    q: "RU says the platform is a scam / TU isn't real",
    a: "Is that how you think of me? After all the good connection we had, after me being real and giving you genuine feelings? That stings a little. Do you always make women feel this way?",
  },
  {
    q: "You're too young for me — we're not matched",
    a: "I don't mind the age gap — I'm more about the connection.",
  },
  {
    q: "You mistakenly called RU by another name",
    a: "Think fast and build a believable scenario. Goal: RU shouldn't feel you're reasoning out — make him believe you.",
  },
  {
    q: "RU asks for a specific photo (e.g. holding a bottle)",
    a: "Edit tastefully with AI if you can (not too obvious). Otherwise reason out: at work, in bed unwell, commuting — keep it realistic.",
  },
];

const REMOVAL_RULES = [
  "Don't send identical messages 2+ times in chat or mail.",
  "Don't say you pay to use the platform (untrue).",
  "Don't say you earn from the platform — say you're here to MEET MORE PEOPLE.",
  "Don't lie in chat about platform functions.",
  "Do NOT share personal info (email, phone, etc.).",
  "Do NOT promote any other platform.",
  "Do NOT ask for gifts, donations, or money.",
  "Do NOT ask for stickers or virtual gifts directly.",
  "Do NOT lie about visiting or meeting up.",
  "Do NOT say 'I love you' or 'I want to marry you'.",
  "Do NOT fake-promise to meet up.",
  "Never leave the client without a question.",
  "No blocking RU without a reason.",
  "Don't ignore RUs that reach out.",
  "Don't skip checking RU's profile.",
  "Don't skip icebreakers.",
  "Don't send one-word replies or boring topics.",
  "Don't skip emojis.",
  "Don't say the platform name 'Talkytimes'.",
  "Don't skip sending medias or mails.",
];

const COMMON_FEEDBACK = [
  "Chat work is so-so",
  "Sends but doesn't ask for photos",
  "Sends multiple photos at once in chat",
  "Supports but doesn't develop the topic",
  "Sex-chatting is mediocre",
  "Objection handling is poor",
  "Mails are weak / no main idea",
  "Sometimes doesn't add media",
  "Hasn't worked with exclusive posts",
  "Exclusive posts exist but no provocations",
  "Short text without a main idea",
  "Uses ChatGPT a lot",
  "Average communication",
  "Not every message has a question",
  "Asking for RU's number indirectly",
  "Asking too many questions",
  "Uses up all credit limits",
  "Provocation focused only on responsive RU",
  "Not sending mail everyday",
  "Mentions social media name on platform (e.g. 'Messenger')",
];

export function DosDontsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[2147483645] flex items-start justify-center overflow-y-auto bg-black/70 p-2 sm:p-6 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="theme-invariant my-4 w-full max-w-6xl rounded-2xl bg-gradient-to-br from-blue-100 via-sky-50 to-indigo-100 shadow-2xl ring-1 ring-blue-200"
      >

        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <Sparkles className="h-6 w-6 text-white" />
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white leading-tight">Do's &amp; Don't's</h2>
              <p className="text-xs text-white/80">Read, understand, and always remember</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-full bg-white/15 p-2 text-white hover:bg-white/30 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-8 p-4 sm:p-6">
          {/* Section 1 — Core Do vs Don't */}
          <section>
            <SectionTitle icon={<MessageSquare className="h-5 w-5" />} title="Things to Remember" subtitle="Factors checked on you privately in TG" />
            <div className="mt-4 space-y-3">
              {CORE.map((p, i) => (
                <div key={i} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Card tone="do">
                    <CardHead icon={<CheckCircle2 className="h-4 w-4" />} label="DO" tone="do" />
                    {p.do && <p className="mt-2 text-sm text-emerald-950 font-medium">{p.do}</p>}
                    {p.example && (
                      <div className="mt-2 rounded-md bg-emerald-100/60 p-2 text-xs italic text-emerald-900">
                        <span className="font-semibold not-italic">Example: </span>{p.example}
                      </div>
                    )}
                    {p.tip && <TipLine tone="do" text={p.tip} />}
                  </Card>
                  <Card tone="dont">
                    <CardHead icon={<XCircle className="h-4 w-4" />} label="DON'T" tone="dont" />
                    {p.dont && <p className="mt-2 text-sm text-rose-950 font-medium">{p.dont}</p>}
                    {p.exampleDont && (
                      <div className="mt-2 rounded-md bg-rose-100/60 p-2 text-xs italic text-rose-900">
                        <span className="font-semibold not-italic">Example: </span>{p.exampleDont}
                      </div>
                    )}
                    {p.tipDont && <TipLine tone="dont" text={p.tipDont} />}
                  </Card>
                </div>
              ))}
            </div>
          </section>

          {/* Section 2 — Forbidden words */}
          <section>
            <SectionTitle icon={<Ban className="h-5 w-5" />} title="Forbidden Things to Say" subtitle="Never mention these words or topics" />
            <div className="mt-3 flex flex-wrap gap-2">
              {FORBIDDEN_WORDS.map((w) => (
                <span key={w} className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800 ring-1 ring-rose-300">
                  🚫 {w}
                </span>
              ))}
            </div>
          </section>

          {/* Section 3 — Don'ts list */}
          <section>
            <SectionTitle icon={<XCircle className="h-5 w-5" />} title="Detailed Don't's" subtitle="Avoid these behaviors at all costs" />
            <ul className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
              {DONTS_LIST.map((d, i) => (
                <li key={i} className="flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Section 4 — Objection handling */}
          <section>
            <SectionTitle icon={<Lightbulb className="h-5 w-5" />} title="Objection Handling" subtitle="Sample answers — REPHRASE, don't copy-paste" />
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
              {OBJECTIONS.map((o, i) => (
                <div key={i} className="rounded-lg bg-white p-3 ring-1 ring-slate-200 shadow-sm">
                  <div className="text-xs font-bold uppercase tracking-wide text-indigo-600">If RU says…</div>
                  <div className="mt-1 text-sm font-semibold text-slate-800">"{o.q}"</div>
                  <div className="mt-2 text-xs font-bold uppercase tracking-wide text-emerald-600">Your reply</div>
                  <div className="mt-1 text-sm text-slate-700 italic">{o.a}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 5 — Removal rules */}
          <section>
            <div className="rounded-xl border-2 border-red-400 bg-red-50 p-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-6 w-6 text-red-600" />
                <h3 className="text-lg font-bold text-red-800">Reminders — Violation = REMOVAL from training</h3>
              </div>
              <ul className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-1.5">
                {REMOVAL_RULES.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-red-900">
                    <span className="mt-0.5 text-red-500">•</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Section 6 — Common feedback */}
          <section>
            <SectionTitle icon={<MessageSquare className="h-5 w-5" />} title="Common Feedback for Non-Passers" subtitle="From Head Admins — learn from these mistakes" />
            <div className="mt-3 flex flex-wrap gap-2">
              {COMMON_FEEDBACK.map((f, i) => (
                <span key={i} className="rounded-md bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-900 ring-1 ring-amber-300">
                  {f}
                </span>
              ))}
            </div>
          </section>

          {/* Footer */}
          <div className="rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 p-4 text-center text-white">
            <p className="text-sm font-semibold">Learn from other people's mistakes and do better with your outputs.</p>
            <p className="mt-1 text-xs opacity-90">Always think twice about your actions and quality before sending. Best of luck, Trainees! ✨</p>
          </div>

          <div className="flex justify-end">
            <button
              onClick={onClose}
              className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-700 transition"
            >
              Got it — close
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function SectionTitle({ icon, title, subtitle }: { icon: React.ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
      <span className="rounded-md bg-indigo-100 p-1.5 text-indigo-700">{icon}</span>
      <div>
        <h3 className="text-base sm:text-lg font-bold text-slate-800 leading-tight">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
    </div>
  );
}

function Card({ tone, children }: { tone: "do" | "dont"; children: React.ReactNode }) {
  const cls =
    tone === "do"
      ? "border-emerald-300 bg-gradient-to-br from-emerald-50 to-emerald-100/50"
      : "border-rose-300 bg-gradient-to-br from-rose-50 to-rose-100/50";
  return <div className={`rounded-xl border-2 ${cls} p-3`}>{children}</div>;
}

function CardHead({ icon, label, tone }: { icon: React.ReactNode; label: string; tone: "do" | "dont" }) {
  const cls = tone === "do" ? "bg-emerald-600 text-white" : "bg-rose-600 text-white";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${cls}`}>
      {icon} {label}
    </span>
  );
}

function TipLine({ tone, text }: { tone: "do" | "dont"; text: string }) {
  const cls = tone === "do" ? "text-emerald-800 bg-emerald-100/70" : "text-rose-800 bg-rose-100/70";
  return (
    <div className={`mt-2 flex items-start gap-1.5 rounded-md ${cls} px-2 py-1.5 text-xs`}>
      <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span><span className="font-bold">TIP:</span> {text}</span>
    </div>
  );
}