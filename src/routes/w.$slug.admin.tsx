import { createFileRoute } from "@tanstack/react-router";
import { AdminGate } from "./admin";

export const Route = createFileRoute("/w/$slug/admin")({
  head: () => ({ meta: [{ title: "Coach Panel — CHECK LISTS" }] }),
  component: AdminGate,
});