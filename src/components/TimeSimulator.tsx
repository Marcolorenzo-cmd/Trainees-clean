import { useTimeSim } from "@/stores/timeSim";

export function TimeSimulator({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useTimeSim();
  if (!open) return null;
  const handleSave = () => {
    s.set({ enabled: true });
    onClose();
  };
  const handleClose = () => {
    // Closing without saving does NOT activate spoofing.
    onClose();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-card p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Developer Time Simulator Control Panel</h2>
          <button onClick={handleClose} className="text-muted-foreground hover:text-foreground">✕</button>
        </div>
        <div className="space-y-3">
          <label className="block text-sm">
            Date
            <input type="date" value={s.date} onChange={(e) => s.set({ date: e.target.value })}
              className="mt-1 w-full rounded border border-input bg-background px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm">
            Time
            <input type="time" value={s.time} onChange={(e) => s.set({ time: e.target.value })}
              className="mt-1 w-full rounded border border-input bg-background px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm">
            Force Training Day
            <select value={s.forcedDay} onChange={(e) => s.set({ forcedDay: e.target.value as any })}
              className="mt-1 w-full rounded border border-input bg-background px-3 py-2 text-sm">
              <option value="auto">Default (Auto)</option>
              <option value="1">Day 1</option>
              <option value="2">Day 2</option>
              <option value="3">Day 3</option>
              <option value="4">Day 4</option>
              <option value="5">Day 5</option>
              <option value="6">Day 6</option>
            </select>
          </label>
          <p className="text-xs text-muted-foreground">
            Press <strong>Save</strong> to activate spoofing with the values above. The date and time are treated as the trainee's LOCAL country time (no timezone conversion). Spoofing is automatically cleared when you return to the login page, so it never persists across sessions.
          </p>
          {s.enabled && (
            <p className="text-xs font-medium text-emerald-600">Spoofing is currently ACTIVE.</p>
          )}
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={handleClose} className="flex-1 rounded border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-secondary">
            Close
          </button>
          <button onClick={handleSave} className="flex-1 rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
