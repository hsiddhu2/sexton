// Two time limits on every request and retries for reads. Spec: .kiro/specs/request-timeout, Properties 1, 2 and 4.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createFetchTransport,
  DEFAULT_ANSWER_TIMEOUT_MS,
  DEFAULT_SILENCE_TIMEOUT_MS,
  isReadRequest,
  requestWithRetry,
  UpstreamError,
  type ReadRequest,
  type Transport,
  type TransportRequest,
  type TransportResponse,
} from "../src/http.js";
import { scorePackages } from "../src/score.js";
import type { PackageRef } from "../src/types.js";
import { FIXTURES_DIR, fixtureDirFor, fixtureRoutes, NOW, routedTransport } from "./helpers.js";

const GET: ReadRequest = { method: "GET", headers: {} };
const HALF = () => 0.5;

/** A fetch that never answers and rejects only when its signal aborts, as the real fetch does. */
function stalledFetch(): { fetch: typeof fetch; calls: () => number } {
  let n = 0;
  const fake = (_url: string, init: RequestInit): Promise<Response> => {
    n++;
    return new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("This operation was aborted", "AbortError")));
    });
  };
  return { fetch: fake as unknown as typeof fetch, calls: () => n };
}

/** A body that sends one chunk and then stalls until its signal aborts. Counts the requests. */
function stalledBodyFetch(): { fetch: typeof fetch; calls: () => number } {
  let n = 0;
  const fake = (_url: string, init: RequestInit): Promise<Response> => {
    n++;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("{"));
        init.signal?.addEventListener("abort", () => controller.error(new DOMException("This operation was aborted", "AbortError")));
      },
    });
    return Promise.resolve(new Response(stream, { status: 200 }));
  };
  return { fetch: fake as unknown as typeof fetch, calls: () => n };
}

/** A body that sends one byte every gapMs, count times. */
function steadyBodyFetch(gapMs: number, parts: readonly string[]): typeof fetch {
  const fake = (): Promise<Response> => {
    let i = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        return new Promise<void>((resolve) => {
          setTimeout(() => {
            const part = parts[i++];
            if (part === undefined) controller.close();
            else controller.enqueue(new TextEncoder().encode(part));
            resolve();
          }, gapMs);
        });
      },
    });
    return Promise.resolve(new Response(stream, { status: 200 }));
  };
  return fake as unknown as typeof fetch;
}

function recordSleeps(): { sleep: (ms: number) => Promise<void>; sleeps: number[] } {
  const sleeps: number[] = [];
  return { sleeps, sleep: (ms) => (sleeps.push(ms), Promise.resolve()) };
}

describe("the default transport ends a request at its limits (2.1, 2.2)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits 15 seconds for an answer and allows 10 seconds of silence in a body", () => {
    expect(DEFAULT_ANSWER_TIMEOUT_MS).toBe(15_000);
    expect(DEFAULT_SILENCE_TIMEOUT_MS).toBe(10_000);
  });

  it("a read whose answer never comes ends at the answer limit, four times, with the backoff sleeps between", async () => {
    const stalled = stalledFetch();
    const { sleep, sleeps } = recordSleeps();
    const result = requestWithRetry(createFetchTransport(stalled.fetch), "https://registry.npmjs.org/x", GET, { sleep, random: HALF }).catch((e: unknown) => e);
    for (let i = 0; i < 4; i++) await vi.advanceTimersByTimeAsync(DEFAULT_ANSWER_TIMEOUT_MS);
    const error = await result;
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(UpstreamError);
    expect((error as Error).message).toBe("no answer within 15000 ms");
    expect(stalled.calls()).toBe(4);
    expect(sleeps).toEqual([250, 500, 1000]);
  });

  it("does not end the wait for an answer before the limit", async () => {
    const stalled = stalledFetch();
    let settled = false;
    void createFetchTransport(stalled.fetch, { answerTimeoutMs: 2_000 })("https://x.invalid/", GET).then(
      () => (settled = true),
      () => (settled = true),
    );
    await vi.advanceTimersByTimeAsync(1_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
  });

  it("a read whose body stalls midway ends at the silence limit and is sent again, four times in all", async () => {
    const stalled = stalledBodyFetch();
    const { sleep, sleeps } = recordSleeps();
    const response = await requestWithRetry(createFetchTransport(stalled.fetch), "https://registry.npmjs.org/x", GET, { sleep, random: HALF });
    const json = response.json().catch((e: unknown) => e);
    for (let i = 0; i < 4; i++) await vi.advanceTimersByTimeAsync(DEFAULT_SILENCE_TIMEOUT_MS);
    const error = await json;
    expect(error).not.toBeInstanceOf(UpstreamError);
    expect((error as Error).message).toBe("no data for 10000 ms");
    expect(stalled.calls()).toBe(4);
    expect(sleeps).toEqual([250, 500, 1000]);
  });

  it("the limited text path ends at the silence limit too", async () => {
    const response = await createFetchTransport(stalledBodyFetch().fetch, { silenceTimeoutMs: 3_000 })("https://x.invalid/", GET);
    const text = response.text?.(1000).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(2_999);
    await vi.advanceTimersByTimeAsync(1);
    expect(((await text) as Error).message).toBe("no data for 3000 ms");
  });

  it("does not cut off a body that arrives slowly but steadily", async () => {
    const parts = ['{"a":', '"', "x".repeat(10), '"', "}"];
    const response = await createFetchTransport(steadyBodyFetch(9_000, parts))("https://x.invalid/", GET);
    const json = response.json();
    await vi.advanceTimersByTimeAsync(9_000 * (parts.length + 1));
    expect(await json).toEqual({ a: "x".repeat(10) });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a healthy request leaves no timer behind, for json and for text (3.1)", async () => {
    const fake = (() => Promise.resolve(new Response('{"a":1}', { status: 200 }))) as unknown as typeof fetch;
    const transport = createFetchTransport(fake);
    expect(await (await transport("https://x.invalid/", GET)).json()).toEqual({ a: 1 });
    expect(await (await transport("https://x.invalid/", GET)).text?.(100)).toEqual({ ok: true, text: '{"a":1}' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a body that is not JSON rejects as before and is not sent again", async () => {
    let n = 0;
    const fake = (() => (n++, Promise.resolve(new Response("<html>", { status: 200 })))) as unknown as typeof fetch;
    const response = await requestWithRetry(createFetchTransport(fake), "https://x.invalid/", GET, { sleep: () => Promise.resolve() });
    await expect(response.json()).rejects.toBeInstanceOf(SyntaxError);
    expect(n).toBe(1);
  });

  it("passes a failed connection through unchanged when the limit has not passed", async () => {
    const boom = new TypeError("fetch failed");
    const fake = (() => Promise.reject(boom)) as unknown as typeof fetch;
    await expect(createFetchTransport(fake)("https://x.invalid/", GET)).rejects.toBe(boom);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("requestWithRetry retries a read after a thrown error (2.3 to 2.6)", () => {
  it("a read that throws a connect error twice and then answers succeeds on the third attempt", async () => {
    let n = 0;
    const answer: TransportResponse = { status: 200, json: () => Promise.resolve({ ok: true }) };
    const transport: Transport = () => (++n <= 2 ? Promise.reject(new TypeError("fetch failed")) : Promise.resolve(answer));
    const response = await requestWithRetry(transport, "https://registry.npmjs.org/x", GET, { sleep: () => Promise.resolve() });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(n).toBe(3);
  });

  it("retries the advisory query, a POST marked read-only", async () => {
    let n = 0;
    const post: ReadRequest = { method: "POST", readOnly: true, headers: {}, body: "{}" };
    const transport: Transport = () => (++n === 1 ? Promise.reject(new TypeError("fetch failed")) : Promise.resolve({ status: 200, json: () => Promise.resolve({}) }));
    expect((await requestWithRetry(transport, "https://api.osv.dev/v1/querybatch", post, { sleep: () => Promise.resolve() })).status).toBe(200);
    expect(n).toBe(2);
  });

  it("a write that reaches it from untyped code is sent once after a thrown error", async () => {
    let n = 0;
    const transport: Transport = () => {
      n++;
      return Promise.reject(new TypeError("fetch failed"));
    };
    const put = { method: "PUT", headers: {}, body: "{}" } as unknown as ReadRequest;
    await expect(requestWithRetry(transport, "https://api.github.com/x", put, { sleep: () => Promise.resolve() })).rejects.toThrow("fetch failed");
    expect(n).toBe(1);
  });

  it("tells a read from a write by its type and its mark, not its address", () => {
    expect(isReadRequest({ method: "GET", headers: {} })).toBe(true);
    expect(isReadRequest({ method: "POST", readOnly: true, headers: {} })).toBe(true);
    expect(isReadRequest({ method: "POST", headers: {} })).toBe(false);
    expect(isReadRequest({ method: "PUT", headers: {} })).toBe(false);
  });

  it("does not compile a write passed to requestWithRetry", () => {
    const never: Transport = () => Promise.reject(new Error("not called"));
    const compileOnly = (): void => {
      // @ts-expect-error a PUT is a write
      void requestWithRetry(never, "u", { method: "PUT", headers: {} });
      // @ts-expect-error a POST that is not marked read-only is a write
      void requestWithRetry(never, "u", { method: "POST", headers: {} });
      const anyRequest: TransportRequest = { method: "GET", headers: {} };
      // @ts-expect-error a request of unknown kind must be narrowed first
      void requestWithRetry(never, "u", anyRequest);
    };
    expect(typeof compileOnly).toBe("function");
  });
});

const BODY = { the: "answer" };
type Outcome = "answer" | "429" | "503" | "thrown" | "timeout";

describe("Property 2: attempts over any sequence of outcomes (2.4, 2.5, 3.2, 3.3)", () => {
  it("never exceeds four attempts, returns a final answer as is, and fails as the last attempt did", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.constantFrom<Outcome>("answer", "429", "503", "thrown", "timeout"), { minLength: 1, maxLength: 8 }),
        fc.boolean(),
        async (outcomes, write) => {
          const answer: TransportResponse = { status: 200, json: () => Promise.resolve(BODY) };
          const errors: Error[] = [];
          let n = 0;
          const transport: Transport = () => {
            const o = outcomes[Math.min(n, outcomes.length - 1)] as Outcome;
            n++;
            if (o === "answer") return Promise.resolve(answer);
            if (o === "429" || o === "503") return Promise.resolve({ status: Number(o), json: () => Promise.resolve({}) });
            const e = new Error(o === "timeout" ? "request timed out after 10000 ms" : "fetch failed");
            errors.push(e);
            return Promise.reject(e);
          };
          const request = (write ? { method: "PUT", headers: {} } : GET) as ReadRequest;
          const result = await requestWithRetry(transport, "u", request, { sleep: () => Promise.resolve() }).then(
            (r) => ({ ok: true as const, r }),
            (e: unknown) => ({ ok: false as const, e }),
          );

          expect(n).toBeLessThanOrEqual(4);
          const sent = outcomes.concat(Array<Outcome>(8).fill(outcomes[outcomes.length - 1] as Outcome)).slice(0, n);
          // A write is never sent again after a thrown error or a timeout.
          if (write) expect(sent.slice(0, -1).every((o) => o === "429" || o === "503")).toBe(true);
          const last = sent[sent.length - 1] as Outcome;
          if (last === "answer") expect(result.ok && result.r.status === 200 && (await result.r.json()) === BODY).toBe(true);
          else if (last === "429" || last === "503") expect(!result.ok && result.e instanceof UpstreamError && result.e.status === Number(last)).toBe(true);
          else expect(!result.ok && result.e === errors[errors.length - 1]).toBe(true);
          // It stops exactly at the first outcome that is final for this request.
          const final = (o: Outcome): boolean => o === "answer" || (write && (o === "thrown" || o === "timeout"));
          const firstFinal = sent.findIndex(final);
          expect(firstFinal === -1 ? n === 4 : firstFinal === n - 1).toBe(true);
        },
      ),
      { numRuns: 1000 },
    );
  });
});

const manifest = JSON.parse(readFileSync(join(FIXTURES_DIR, "packages.json"), "utf8")) as PackageRef[];
const recorded = manifest.every((p) => existsSync(join(fixtureDirFor(p.name), "packument.json")));

describe.skipIf(!recorded)("Property 4: a scan where some requests fail once gives the clean report (3.1)", () => {
  it("equals the report over a clean transport", async () => {
    const routes = manifest.flatMap((p) => fixtureRoutes(p.name, p.installedVersion));
    const clean = routedTransport(routes);
    const flakySource = routedTransport(routes);
    const seen = new Set<string>();
    let thrown = 0;
    // Every second distinct request fails once with a connect error, then answers as recorded.
    const flaky: Transport = (url, request) => {
      const key = `${request.method} ${url} ${request.headers["Accept"] ?? ""} ${request.body ?? ""}`;
      if (!seen.has(key)) {
        seen.add(key);
        if (seen.size % 2 === 0) {
          thrown++;
          return Promise.reject(new TypeError("fetch failed"));
        }
      }
      return flakySource.transport(url, request);
    };
    const deps = { clock: () => NOW, retry: { sleep: () => Promise.resolve() } };
    const expected = await scorePackages(manifest, { ...deps, transport: clean.transport });
    const actual = await scorePackages(manifest, { ...deps, transport: flaky });
    expect(thrown).toBeGreaterThan(5);
    expect(actual).toEqual(expected);
  });
});
