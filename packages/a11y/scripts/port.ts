import { connect } from "node:net";
import { setTimeout as sleepFor } from "node:timers/promises";

// The port the package's preview server listens on. A variant whose server
// outlived its run keeps it bound, and every variant after it then tests that
// old server or fails to start its own.
export const PREVIEW_PORT = 4173;

// How often the wait asks again.
export const POLL_MS = 250;

// Whether anything answers on the preview port, over IPv4 or IPv6.
export function portTaken(): Promise<boolean> {
  const probe = (host: string): Promise<boolean> =>
    new Promise((resolve) => {
      const socket = connect({ host, port: PREVIEW_PORT });
      socket.setTimeout(1000);
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("timeout", () => {
        socket.destroy();
        resolve(false);
      });
      socket.once("error", () => resolve(false));
    });
  return Promise.all([probe("127.0.0.1"), probe("::1")]).then((hits) => hits.includes(true));
}

export interface PortWait {
  taken?: () => Promise<boolean>;
  now?: () => number;
  sleep?: (ms: number) => Promise<unknown>;
}

// A server that just shut down can hold the port for a moment, so the wait
// asks every 250 ms until the port is free or deadlineMs has passed. True
// when the port is free. The probe and the clock can be handed in, so a
// test needs no socket and no real time.
export async function waitForPort(
  deadlineMs: number,
  { taken = portTaken, now = Date.now, sleep = sleepFor }: PortWait = {},
): Promise<boolean> {
  const end = now() + deadlineMs;
  for (;;) {
    if (!(await taken())) return true;
    if (now() >= end) return false;
    await sleep(POLL_MS);
  }
}
