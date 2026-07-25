import { useEffect } from "react";
import { Undo2, Redo2 } from "lucide-react";
import { undo, redo, useUndoState } from "@/lib/undo";

export function UndoRedoButtons() {
  const { canUndo, canRedo, undoLabel, redoLabel } = useUndoState();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const editable =
        tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" ||
        (target && (target as HTMLElement).isContentEditable);
      if (editable) return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex flex-row items-center justify-center gap-2">
      <button
        onClick={() => undo()}
        disabled={!canUndo}
        title={canUndo ? `Undo: ${undoLabel} (Ctrl+Z)` : "Nothing to undo"}
        aria-label="Undo"
        className="inline-flex items-center justify-center h-10 w-10 rounded-full bg-muted text-foreground shadow-md ring-1 ring-border hover:bg-primary/10 hover:text-primary hover:scale-105 active:scale-95 transition disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Undo2 className="h-4 w-4" />
      </button>
      <button
        onClick={() => redo()}
        disabled={!canRedo}
        title={canRedo ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : "Nothing to redo"}
        aria-label="Redo"
        className="inline-flex items-center justify-center h-10 w-10 rounded-full bg-muted text-foreground shadow-md ring-1 ring-border hover:bg-primary/10 hover:text-primary hover:scale-105 active:scale-95 transition disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Redo2 className="h-4 w-4" />
      </button>
    </div>
  );
}