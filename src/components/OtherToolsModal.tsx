import { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X, ExternalLink, LogIn, Send, BookOpen, Users, Sparkles,
  MessageCircleQuestion, Snowflake, Rocket,
} from "lucide-react";

type Tool = {
  title: string;
  desc: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string; // gradient classes
  ring: string;
  cta: string;
};

const TOOLS: Tool[] = [
  {
    title: "TalkyTimes",
    desc: "Log in to your TU account and start your shift.",
    href: "https://talkytimes.com/auth/login",
    icon: LogIn,
    accent: "from-rose-500 to-pink-600",
    ring: "ring-rose-200",
    cta: "Open login",
  },
  {
    title: "Trainee's Guide Channel",
    desc: "Telegram channel with announcements and daily guides.",
    href: "https://t.me/+mLMF0xiQD3JhZTk1",
    icon: Send,
    accent: "from-sky-500 to-blue-600",
    ring: "ring-sky-200",
    cta: "Join channel",
  },
  {
    title: "Training Instructions",
    desc: "The full written training document — read this first.",
    href: "https://docs.google.com/document/d/1ubI-7CDBPXjKZt8YGcotpcv9i7IIoMlKXHP6cWr15yU/edit?pli=1&tab=t.xxajtokdo0t6",
    icon: BookOpen,
    accent: "from-violet-500 to-fuchsia-600",
    ring: "ring-violet-200",
    cta: "Open doc",
  },
  {
    title: "TU Personas",
    desc: "Sheet of TU profiles, bios and personality references.",
    href: "https://docs.google.com/spreadsheets/d/1AMneoGY7Nuh0pycMtDseN8a1CXWeKYn5aPU_g4PMScw/edit?gid=0#gid=0",
    icon: Users,
    accent: "from-emerald-500 to-teal-600",
    ring: "ring-emerald-200",
    cta: "Open sheet",
  },
  {
    title: "1st Day Instructions",
    desc: "Slide deck walking through Day 1 tasks step-by-step.",
    href: "https://docs.google.com/presentation/d/102FVQaDjaeSblQXhDYD57izyvw450Ml_jCcFZRI64rk/edit?slide=id.g39f3751e30a_0_1063#slide=id.g39f3751e30a_0_1063",
    icon: Rocket,
    accent: "from-amber-500 to-orange-600",
    ring: "ring-amber-200",
    cta: "Open slides",
  },
  {
    title: "Day 2-6 · Q&A Guide · FAQ",
    desc: "Common questions and answers for the rest of your training week.",
    href: "https://docs.google.com/document/d/1tnwOK8KWHpiuzqJlWUd3zwm4T660y2A1YZAtXRqzVaw/edit?tab=t.8i1mpmaliol2#heading=h.38ywipwkpt4h",
    icon: MessageCircleQuestion,
    accent: "from-indigo-500 to-purple-600",
    ring: "ring-indigo-200",
    cta: "Open guide",
  },
  {
    title: "Sample Icebreakers",
    desc: "Ready-to-use opening lines to spark new conversations.",
    href: "https://docs.google.com/spreadsheets/d/1JfRrtsHcdRQloXaf3j3dDNAdeqUfDCJs0nly9cOY-BY/edit?gid=375252795#gid=375252795",
    icon: Snowflake,
    accent: "from-cyan-500 to-sky-600",
    ring: "ring-cyan-200",
    cta: "Open sheet",
  },
];

function ToolCard({ tool }: { tool: Tool }) {
  const Icon = tool.icon;
  return (
    <a
      href={tool.href}
      target="_blank"
      rel="noreferrer"
      className={`group relative overflow-hidden rounded-2xl bg-white border border-slate-200 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 ring-1 ${tool.ring} hover:ring-2`}
    >
      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${tool.accent}`} />
      <div className="p-5 flex flex-col h-full">
        <div className="flex items-start gap-3 mb-3">
          <div className={`shrink-0 rounded-xl p-2.5 bg-gradient-to-br ${tool.accent} text-white shadow-sm`}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 leading-tight">{tool.title}</h3>
          </div>
        </div>
        <p className="text-sm text-slate-600 flex-1">{tool.desc}</p>
        <div className={`mt-4 inline-flex items-center gap-1.5 text-sm font-medium bg-gradient-to-r ${tool.accent} bg-clip-text text-transparent group-hover:gap-2 transition-all`}>
          {tool.cta} <ExternalLink className="h-3.5 w-3.5 text-slate-500 group-hover:text-slate-700" />
        </div>
      </div>
    </a>
  );
}

export function OtherToolsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-start sm:items-center justify-center p-2 sm:p-6 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
      <div
        className="theme-invariant relative w-full max-w-5xl bg-gradient-to-br from-blue-100 via-sky-50 to-indigo-100 rounded-2xl shadow-2xl border border-blue-200 my-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 sm:px-7 py-4 border-b border-blue-200 bg-blue-50/80 backdrop-blur rounded-t-2xl">
          <div className="flex items-center gap-3 min-w-0">
            <div className="rounded-xl p-2 bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 leading-tight">Other Tools</h1>
              <p className="text-xs text-slate-500">Quick links to everything you need during training.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-7">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {TOOLS.map((t) => <ToolCard key={t.title} tool={t} />)}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default OtherToolsModal;
