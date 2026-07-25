import { useEffect, useRef, useState } from "react";
import { Palette, Check } from "lucide-react";

export type ThemeKey =
  | "light" | "midnight" | "mint" | "sunset" | "violet" | "marco" | "love";

type ThemeDef = { key: ThemeKey; label: string; hint: string; swatch: string[]; pro?: boolean };

const BASE_THEMES: ThemeDef[] = [
  { key: "light",    label: "Default",       hint: "Original light theme", swatch: ["#eef2ff", "#dbeafe", "#3b82f6"] },
  { key: "midnight", label: "Midnight Blue", hint: "Modern & Professional", swatch: ["#0a1024", "#111a3a", "#3b82f6"] },
  { key: "mint",     label: "Mint Green",    hint: "Fresh & Friendly",     swatch: ["#e6faf1", "#c9f2df", "#10b981"] },
  { key: "sunset",   label: "Sunset",        hint: "Warm & Energetic",     swatch: ["#fff1e6", "#ffd9b8", "#f97316"] },
  { key: "violet",   label: "Violet",        hint: "Creative & Elegant",   swatch: ["#f3ecff", "#e3d3ff", "#8b5cf6"] },
  { key: "marco",    label: "Marco Style",   hint: "Deep Blue · Neon Glow", swatch: ["#0a1330", "#1a2a6b", "#a04bff", "#ff8a3d"] },
  { key: "love",     label: "Love",          hint: "Bordeaux · Rose-Gold · Ivory", swatch: ["#faf0ec", "#f3d3cc", "#c07a6b", "#5a1a1f"] },
];

const PRO_THEMES: ThemeDef[] = [];
const PRO_ONLY = PRO_THEMES.filter((t) => !BASE_THEMES.some((b) => b.key === t.key));

const TRAINEE_KEY = "trainee-theme";
const ADMIN_KEY = "admin-theme";
const TRAINEE_DEFAULT: ThemeKey = "light";
const ADMIN_DEFAULT: ThemeKey = "marco";

function isAdminPath(path: string) {
  return path === "/admin" || path.startsWith("/admin/") || /^\/w\/[^/]+\/admin/.test(path);
}

export function applyStoredTheme() {
  if (typeof window === "undefined") return;
  const admin = isAdminPath(window.location.pathname);
  const key = admin ? ADMIN_KEY : TRAINEE_KEY;
  const fallback = admin ? ADMIN_DEFAULT : TRAINEE_DEFAULT;
  const t = (localStorage.getItem(key) as ThemeKey) || fallback;
  document.documentElement.setAttribute("data-theme", t);
}

export function ThemeSwitcher({ pro = false }: { pro?: boolean } = {}) {
  const THEMES = pro ? [...BASE_THEMES, ...PRO_ONLY] : BASE_THEMES;
  const STORAGE_KEY = pro ? ADMIN_KEY : TRAINEE_KEY;
  const DEFAULT_THEME = pro ? ADMIN_DEFAULT : TRAINEE_DEFAULT;
  const [theme, setTheme] = useState<ThemeKey>(DEFAULT_THEME);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = (localStorage.getItem(STORAGE_KEY) as ThemeKey) || DEFAULT_THEME;
    setTheme(t);
    document.documentElement.setAttribute("data-theme", t);
  }, []);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const pick = (k: ThemeKey) => {
    setTheme(k);
    localStorage.setItem(STORAGE_KEY, k);
    document.documentElement.setAttribute("data-theme", k);
    setOpen(false);
  };

  const active = THEMES.find((t) => t.key === theme) ?? THEMES[0];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="glass-chip rounded-lg px-2.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold"
        title="Change theme"
      >
        <Palette className="h-3.5 w-3.5 text-primary" />
        <span className="hidden sm:inline">Theme</span>
        <span className="flex gap-0.5">
          {active.swatch.map((c) => (
            <span key={c} className="h-2.5 w-2.5 rounded-full border border-white/70" style={{ background: c }} />
          ))}
        </span>
      </button>
      {open && (() => {
        const DARK_THEMES: ThemeKey[] = ["marco", "midnight"];
        const isDark = DARK_THEMES.includes(theme);
        const accents: Record<string, { edge: string; glow: string; check: string; hover: string; sel: string }> = {
          marco:    { edge: "rgba(160, 75, 255, 0.35)", glow: "rgba(160, 75, 255, 0.22)", check: "#73ffb8", hover: "rgba(255, 138, 61, 0.15)", sel: "rgba(160, 75, 255, 0.22)" },
          midnight: { edge: "rgba(59, 130, 246, 0.35)", glow: "rgba(59, 130, 246, 0.22)", check: "#5eead4", hover: "rgba(59, 130, 246, 0.15)", sel: "rgba(59, 130, 246, 0.22)" },
        };
        const a = accents[theme] ?? accents.marco;
        const panelBg     = isDark ? "rgba(15, 20, 45, 0.85)" : "#ffffff";
        const panelBorder = isDark ? `1px solid ${a.edge}`    : "1px solid #e2e8f0";
        const headerColor = isDark ? "rgba(230, 235, 255, 0.75)" : "#64748b";
        const headerBorder = isDark ? "1px solid rgba(255, 255, 255, 0.08)" : "1px solid #f1f5f9";
        const labelColor  = isDark ? "#f5f8ff" : "#0f172a";
        const hintColor   = isDark ? "rgba(210, 218, 240, 0.75)" : "#64748b";
        const swatchBorder = isDark ? "1px solid rgba(255, 255, 255, 0.25)" : "1px solid #e2e8f0";
        const checkColor  = isDark ? a.check : "#059669";
        const selectedBg  = isDark ? a.sel : "#f1f5f9";
        const hoverBg     = isDark ? a.hover : "#f8fafc";
        return (
          <div
            className="theme-switcher-panel absolute right-0 mt-2 w-72 z-50 rounded-xl shadow-2xl overflow-hidden max-h-[70vh] overflow-y-auto"
            style={{
              background: panelBg,
              border: panelBorder,
              backdropFilter: isDark ? "blur(22px) saturate(160%)" : undefined,
              boxShadow: isDark ? `0 20px 60px -10px ${a.glow}` : undefined,
            }}
          >
            <div
              className="px-3 py-2 text-[10px] uppercase tracking-wider"
              style={{ color: headerColor, borderBottom: headerBorder }}
            >
              Choose a theme
            </div>
            <ul className="py-1">
              {THEMES.map((t) => {
                const selected = theme === t.key;
                return (
                  <li key={t.key}>
                    <button
                      type="button"
                      onClick={() => pick(t.key)}
                      className="w-full flex items-center gap-3 px-3 py-2 text-left transition"
                      style={{ background: selected ? selectedBg : "transparent" }}
                      onMouseEnter={(e) => {
                        if (!selected) e.currentTarget.style.background = hoverBg;
                      }}
                      onMouseLeave={(e) => {
                        if (!selected) e.currentTarget.style.background = "transparent";
                      }}
                    >
                      <span className="flex gap-1 shrink-0">
                        {t.swatch.map((c) => (
                          <span key={c} className="h-4 w-4 rounded-full" style={{ background: c, border: swatchBorder }} />
                        ))}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="block text-sm font-semibold truncate" style={{ color: labelColor }}>{t.label}</span>
                          {t.pro && <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-gradient-to-r from-amber-500 to-fuchsia-600" style={{ color: "#ffffff" }}>Pro</span>}
                        </span>
                        <span className="block text-[11px] truncate" style={{ color: hintColor }}>{t.hint}</span>
                      </span>
                      {selected && <Check className="h-4 w-4 shrink-0" style={{ color: checkColor }} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })()}
    </div>
  );
}

export default ThemeSwitcher;
