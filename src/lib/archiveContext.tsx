import { createContext, useContext } from "react";
import type { BatchSnapshot } from "@/lib/batches";

export type ArchiveCtx = {
  archiveId: string;
  workspaceId: string;
  snapshot: BatchSnapshot;
  editing: boolean;
  /** Upsert an evaluation row by (trainee_id, day_number). */
  updateEvaluation: (traineeId: string, day: number, patch: Record<string, any>) => void;
};

export const ArchiveContext = createContext<ArchiveCtx | null>(null);

/** Returns the archive context, or null when running against the live workspace. */
export function useArchive(): ArchiveCtx | null {
  return useContext(ArchiveContext);
}

/** Small helper used inside tabs that don't carry batch data. */
export function ArchiveNotIncludedNote({ what }: { what: string }) {
  return (
    <div className="glass-card p-4 text-center">
      <p className="text-sm font-semibold">{what} is not part of a batch snapshot.</p>
      <p className="mt-1 text-xs text-muted-foreground">
        These settings are workspace-wide and stay live even after archiving. Return to the live Admin Panel to change them.
      </p>
    </div>
  );
}