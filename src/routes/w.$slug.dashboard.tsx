import { createFileRoute, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Dashboard } from "./dashboard";
import { resolveWorkspaceBySlug, setTraineeWs } from "@/lib/workspace";

export const Route = createFileRoute("/w/$slug/dashboard")({
  head: () => ({ meta: [{ title: "My Tasks — CHECK LISTS" }] }),
  component: WorkspaceDashboard,
});

function WorkspaceDashboard() {
  const { slug } = useParams({ from: "/w/$slug/dashboard" });
  const [ready, setReady] = useState(false);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let alive = true;
    setReady(false);
    setNotFound(false);
    (async () => {
      const ws = await resolveWorkspaceBySlug(slug);
      if (!alive) return;
      if (!ws || ws.disabled) {
        setNotFound(true);
        return;
      }
      setTraineeWs(ws.id, ws.slug);
      setReady(true);
    })();
    return () => { alive = false; };
  }, [slug]);

  if (notFound) {
    return (
      <div className="min-h-screen app-bg flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-3xl font-bold mb-3">Workspace not found</h1>
        <p className="text-sm text-muted-foreground">This coach trainee panel link is not active.</p>
      </div>
    );
  }

  if (!ready) return <div className="min-h-screen app-bg p-8 text-center">Loading…</div>;
  return <Dashboard />;
}