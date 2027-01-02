/**
 * Counts how many database round trips a piece of code waits for, one after
 * another.
 *
 * Production reaches Neon over HTTP, so each statement costs one network round
 * trip however fast it runs. Statements issued together overlap and cost a
 * single wait. What an operator feels is therefore the number of WAITS, not the
 * number of statements: both are reported.
 */

import { Pool } from "pg";
import { vi } from "vitest";

export interface RoundTrips<T> {
  /** What the measured code returned. */
  result: T;
  /** Statements sent. */
  statements: number;
  /** Groups of overlapping statements, i.e. consecutive network waits. */
  waits: number;
}

/**
 * Run `fn` and count its statements and its consecutive waits.
 *
 * Every statement is held for a few milliseconds so that statements issued
 * together reliably overlap, whatever the speed of the local database.
 *
 * @param fn      - Code to measure. Must use the `local` database driver.
 * @param delayMs - Latency added to each statement.
 */
export async function countRoundTrips<T>(
  fn: () => Promise<T>,
  delayMs = 5,
): Promise<RoundTrips<T>> {
  const original = Pool.prototype.query as (...args: unknown[]) => Promise<unknown>;
  let inFlight = 0;
  let statements = 0;
  let waits = 0;

  const spy = vi.spyOn(Pool.prototype, "query").mockImplementation(async function (
    this: Pool,
    ...args: unknown[]
  ) {
    statements += 1;
    if (inFlight === 0) waits += 1;
    inFlight += 1;
    try {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return await original.apply(this, args);
    } finally {
      inFlight -= 1;
    }
  } as never);

  try {
    return { result: await fn(), statements, waits };
  } finally {
    spy.mockRestore();
  }
}
