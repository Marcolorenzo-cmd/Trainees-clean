import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ForcedDay = "auto" | "1" | "2" | "3" | "4" | "5" | "6";

interface TimeSimState {
  enabled: boolean;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  forcedDay: ForcedDay;
  set: (p: Partial<Omit<TimeSimState, "set">>) => void;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const useTimeSim = create<TimeSimState>()(
  persist(
    (set) => ({
      enabled: false,
      date: today(),
      time: "10:00",
      forcedDay: "auto",
      set: (p) => set(p),
    }),
    { name: "time-sim" },
  ),
);
