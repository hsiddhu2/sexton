// HTTP transport with User-Agent stamping, a time limit and backoff. Requirements 8, 9. Spec request-timeout.

import { USER_AGENT } from "./version.js";

export interface TransportRequest {
  readonly method: "GET" | "POST" | "PUT";
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  /** "manual" turns redirect following off, so a 3xx is answered as itself (spec hosted-plans, Requirement 2.10). */
  readonly redirect?: "manual";
  /** Marks a POST that only reads, such as the advisory query, so it may be retried (spec request-timeout, 2.7). */
  readonly readOnly?: true;
}

/** A request that only reads: a GET, or a POST marked readOnly. Only these go through requestWithRetry (2.6). */
export type ReadRequest = TransportRequest & ({ readonly method: "GET" } | { readonly method: "POST"; readonly readOnly: true });

export function isReadRequest(request: TransportRequest): request is ReadRequest {
  return request.method === "GET" || (request.method === "POST" && request.readOnly === true);
}

export type TextBody =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: "too-large" | "invalid-encoding" };

export interface TransportResponse {
  readonly status: number;
  /** Parses the body as JSON. Rejects when the body is not JSON. */
  json(): Promise<unknown>;
  /** Reads the body as UTF-8 text, stopping once more than limitBytes bytes arrive. Optional so existing fakes still compile. */
  readonly text?: (limitBytes: number) => Promise<TextBody>;
}

/** The only thing that touches the network. Injectable so tests never do. Requirement 10.3. */
export type Transport = (url: string, request: TransportRequest) => Promise<TransportResponse>;

export type Sleep = (ms: number) => Promise<void>;
export type Random = () => number;

export interface RetryOptions {
  readonly sleep?: Sleep;
  readonly random?: Random;
  readonly maxRetries?: number;
  readonly baseDelayMs?: number;
}

export const RETRY_STATUSES: ReadonlySet<number> = new Set([429, 503]);
export const DEFAULT_MAX_RETRIES = 3;
export const DEFAULT_BASE_DELAY_MS = 500;
/** Time limit for the answer: the connection and the wait for the status and headers (spec request-timeout, 2.1). */
export const DEFAULT_ANSWER_TIMEOUT_MS = 15_000;
/** Time limit for silence in the body: restarted each time data arrives (spec request-timeout, 2.1). */
export const DEFAULT_SILENCE_TIMEOUT_MS = 10_000;

export interface FetchTransportOptions {
  readonly answerTimeoutMs?: number;
  readonly silenceTimeoutMs?: number;
}

export class UpstreamError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
  ) {
    super(`HTTP ${status} from ${url}`);
    this.name = "UpstreamError";
  }
}

/** Errors the default transport raised while it read a body: the connection failed, not the content. */
const BODY_FAILURES = new WeakSet<object>();

function bodyFailure(error: unknown): unknown {
  if (typeof error === "object" && error !== null) BODY_FAILURES.add(error);
  return error;
}

/** True when a body read failed on the connection, so a read may be sent again (spec request-timeout, 2.3). */
function isBodyFailure(error: unknown): boolean {
  return typeof error === "object" && error !== null && BODY_FAILURES.has(error);
}

function unrefTimer(timer: ReturnType<typeof setTimeout>): void {
  // A pending timer must never keep a process alive.
  (timer as { unref?: () => void }).unref?.();
}

/**
 * Default transport over global fetch. Stamps the User-Agent on every request (Requirement 8.2).
 * Two limits (spec request-timeout, 2.1, 2.2): the answer must arrive within answerTimeoutMs, and the body may not
 * fall silent for silenceTimeoutMs. A body that keeps arriving is never cut off. A timeout is a plain Error.
 */
export function createFetchTransport(fetchImpl: typeof fetch = fetch, options: FetchTransportOptions = {}): Transport {
  const answerMs = options.answerTimeoutMs ?? DEFAULT_ANSWER_TIMEOUT_MS;
  const silenceMs = options.silenceTimeoutMs ?? DEFAULT_SILENCE_TIMEOUT_MS;
  return async (url, request) => {
    const controller = new AbortController();
    const init: RequestInit = {
      method: request.method,
      headers: { ...request.headers, "User-Agent": USER_AGENT },
      signal: controller.signal,
    };
    if (request.body !== undefined) init.body = request.body;
    if (request.redirect === "manual") init.redirect = "manual";
    const timer = setTimeout(() => controller.abort(), answerMs);
    unrefTimer(timer);
    let response: Response;
    try {
      response = await fetchImpl(url, init);
    } catch (error) {
      if (controller.signal.aborted) throw new Error(`no answer within ${String(answerMs)} ms`, { cause: error });
      throw error;
    } finally {
      clearTimeout(timer);
    }
    const reader = (): BodyReader => bodyReader(response, controller, silenceMs);
    return {
      status: response.status,
      // Decoded as Response.json() decodes: UTF-8, a leading byte order mark dropped, a parse error is a SyntaxError.
      json: async () => JSON.parse(new TextDecoder().decode((await readAll(reader(), Number.POSITIVE_INFINITY)) ?? new Uint8Array())) as unknown,
      text: (limitBytes) => readLimitedText(reader(), limitBytes, response.headers),
    };
  };
}

interface BodyReader {
  /** The next piece of data, or null at the end. Rejects when the body is silent for too long or the connection fails. */
  next(): Promise<Uint8Array | null>;
  cancel(): Promise<void>;
}

function bodyReader(response: Response, controller: AbortController, silenceMs: number): BodyReader {
  const stream = response.body;
  if (stream === null) return { next: () => Promise.resolve(null), cancel: () => Promise.resolve() };
  const reader = stream.getReader();
  return {
    async next() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const silence = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          void reader.cancel().catch(() => undefined);
          reject(bodyFailure(new Error(`no data for ${String(silenceMs)} ms`)));
        }, silenceMs);
        unrefTimer(timer);
      });
      try {
        const { done, value } = await Promise.race([
          reader.read().catch((error: unknown) => {
            throw bodyFailure(controller.signal.aborted ? new Error(`no data for ${String(silenceMs)} ms`, { cause: error }) : error);
          }),
          silence,
        ]);
        return done ? null : value;
      } finally {
        clearTimeout(timer);
      }
    },
    cancel: () => reader.cancel().catch(() => undefined),
  };
}

/** Reads the body to its end, or answers null once more than limitBytes arrive. */
async function readAll(body: BodyReader, limitBytes: number): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const value = await body.next();
    if (value === null) break;
    total += value.byteLength;
    if (total > limitBytes) {
      await body.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Reads a body as UTF-8 under an inclusive byte limit. Requirement 2.11. */
async function readLimitedText(body: BodyReader, limitBytes: number, headers: Headers): Promise<TextBody> {
  const declared = headers.get("content-length");
  if (declared !== null && /^\d+$/.test(declared)) {
    const length = Number(declared);
    if (Number.isSafeInteger(length) && length > limitBytes) {
      await body.cancel();
      return { ok: false, reason: "too-large" };
    }
  }
  const bytes = await readAll(body, limitBytes);
  if (bytes === null) return { ok: false, reason: "too-large" };
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, reason: "invalid-encoding" };
  }
}

/** Full-jitter delay for a retry attempt. Attempt 0 is the first retry. Requirement 9.3. */
export function backoffDelay(attempt: number, random: Random, baseDelayMs = DEFAULT_BASE_DELAY_MS): number {
  const base = baseDelayMs * 2 ** attempt;
  return Math.floor(random() * base);
}

type Attempt = { readonly ok: true; readonly response: TransportResponse } | { readonly ok: false; readonly error: unknown };

/**
 * Sends a read request and retries on 429, 503, a thrown error or a timeout, at most maxRetries times in all.
 * Any other status returns at once. Throws UpstreamError when retries run out on a status, and rethrows the last
 * error when they run out on a thrown error. A body that fails on the connection while it is read, including a
 * silence timeout, sends the request again from the same budget. Requirement 9, spec request-timeout 2.3 to 2.6.
 */
export async function requestWithRetry(
  transport: Transport,
  url: string,
  request: ReadRequest,
  options: RetryOptions = {},
): Promise<TransportResponse> {
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  // The type admits reads only. A call from plain JavaScript with a write is still never repeated after a throw.
  const retryThrown = isReadRequest(request);
  let retries = 0;

  const send = async (): Promise<Attempt> => {
    try {
      return { ok: true, response: await transport(url, request) };
    } catch (error) {
      return { ok: false, error };
    }
  };
  const retryable = (a: Attempt): boolean => (a.ok ? RETRY_STATUSES.has(a.response.status) : retryThrown);
  const backOff = async (): Promise<void> => {
    await sleep(backoffDelay(retries, random, baseDelayMs));
    retries++;
  };

  /** One answer, retried while the budget lasts. */
  const answer = async (first: Attempt): Promise<TransportResponse> => {
    let last = first;
    while (retries < maxRetries && retryable(last)) {
      await backOff();
      last = await send();
    }
    if (!last.ok) throw last.error;
    if (RETRY_STATUSES.has(last.response.status)) throw new UpstreamError(url, last.response.status);
    return last.response;
  };

  /** Reads a body. On a connection failure it asks again, and reads the new body only when the status is the same. */
  const readBody = async <T>(start: TransportResponse, read: (r: TransportResponse) => Promise<T>): Promise<T> => {
    let current = start;
    for (;;) {
      try {
        return await read(current);
      } catch (error) {
        if (!retryThrown || !isBodyFailure(error) || retries >= maxRetries) throw error;
        await backOff();
        const next = await answer(await send());
        if (next.status !== start.status) throw error;
        current = next;
      }
    }
  };

  const first = await answer(await send());
  const readText = (r: TransportResponse, limitBytes: number): Promise<TextBody> =>
    r.text === undefined ? Promise.reject(new Error("transport cannot read text")) : r.text(limitBytes);
  return {
    status: first.status,
    json: () => readBody(first, (r) => r.json()),
    ...(first.text !== undefined ? { text: (limitBytes: number) => readBody(first, (r) => readText(r, limitBytes)) } : {}),
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
