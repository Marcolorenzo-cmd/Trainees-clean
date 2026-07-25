import type { ScoreSnapshot } from "@/lib/scoreSnapshot";

/**
 * "XLSX-looking" sheet. Scrollable both axes.
 * When `onToggleCell` is provided, score cells (col >= 3) toggle 0/1 on click.
 * Name and Source ID columns are always read-only.
 */
export function ScoreTable({
  snapshot,
  height = "55vh",
  onToggleCell,
}: {
  snapshot: ScoreSnapshot;
  height?: string | "none";
  onToggleCell?: (rowIndex: number, colIndex: number, nextValue: 0 | 1) => void;
}) {
  if (!snapshot.rows.length) {
    return <p className="text-sm text-muted-foreground italic">No trainees / no data yet.</p>;
  }
  const isMobile = typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches;
  const colW = {
    id: isMobile ? 70 : 110,
    name: isMobile ? 100 : 160,
    score: isMobile ? 36 : 90,
    day: isMobile ? 60 : 110,
  };
  const nameLeft = colW.id;
  const unconstrained = height === "none";
  return (
    <div
      className={`score-sheet ${unconstrained ? "overflow-x-auto overflow-y-visible" : "overflow-auto"} rounded border bg-white text-black`}
      style={{ maxHeight: unconstrained ? undefined : height, pointerEvents: "auto" }}
    >

      <table className="border-separate text-[10px] sm:text-xs" style={{ minWidth: "max-content", borderSpacing: 0 }}>
        <thead className="bg-[#1f6e3b] text-white">
          <tr>
            {snapshot.headers.map((h, i) => {
              const frozen = i < 2; // freeze Source ID + Name
              const left = i === 0 ? 0 : i === 1 ? nameLeft : undefined;
              const width = i === 0 ? colW.id : i === 1 ? colW.name : i === 2 ? colW.day : colW.score;
              return (
                <th
                  key={i}
                  className="border border-[#0f4322] px-1 sm:px-2 py-1 text-left font-semibold whitespace-nowrap bg-[#1f6e3b]"
                  style={{
                    minWidth: width,
                    maxWidth: i === 1 ? width : undefined,
                    position: "sticky",
                    top: 0,
                    left: frozen ? left : undefined,
                    zIndex: frozen ? 30 : 20,
                    boxShadow: i === 1 ? "2px 0 0 #0f4322" : undefined,
                  }}
                >
                  {h}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {snapshot.rows.map((r, ri) => {
            const rowBg = ri % 2 ? "#f7f7f7" : "#ffffff";
            return (
              <tr key={ri} style={{ background: rowBg }}>
                {r.map((cell, ci) => {
                  const frozen = ci < 2;
                  const left = ci === 0 ? 0 : ci === 1 ? nameLeft : undefined;
                  const width = ci === 0 ? colW.id : ci === 1 ? colW.name : ci === 2 ? colW.day : colW.score;
                  return (
                    <td
                      key={ci}
                      onClick={() => {
                        if (!onToggleCell || ci < 3) return;
                        const next = cell === 1 ? 0 : 1;
                        onToggleCell(ri, ci, next as 0 | 1);
                      }}
                      className={`border border-[#cfcfcf] px-1 sm:px-2 py-1 whitespace-nowrap ${ci === 1 ? "overflow-hidden text-ellipsis" : ""} ${
                        ci === 2 ? "font-bold text-center" : ci > 2 ? "text-center" : ""
                      } ${onToggleCell && ci > 2 ? "cursor-pointer hover:bg-yellow-100" : ""}`}
                      style={{
                        position: frozen ? "sticky" : undefined,
                        left: frozen ? left : undefined,
                        zIndex: frozen ? 10 : undefined,
                        background: rowBg,
                        boxShadow: ci === 1 ? "2px 0 0 #cfcfcf" : undefined,
                        minWidth: width,
                        maxWidth: ci === 1 ? width : undefined,
                      }}
                      title={ci === 1 ? String(cell) : undefined}
                    >
                      {cell === 0 && ci > 2 ? <span className="text-red-600">0</span> : String(cell)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
