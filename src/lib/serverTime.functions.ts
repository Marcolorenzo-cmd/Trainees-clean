import { createServerFn } from "@tanstack/react-start";

// Trusted UTC "now" from the server. Trainees' devices can have wrong clocks
// or timezones which would otherwise flip an on-time trainee to absent when
// the phase (ontime/late/absent) is computed on the client.
export const getServerNowMs = createServerFn({ method: "GET" }).handler(async () => {
  return { nowMs: Date.now() };
});