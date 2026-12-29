/**
 * Client for ams-api.
 *
 * Replaces the old `callGoApi` proxy. The Go service it pointed at never
 * existed; this talks to the FastAPI backend that does.
 *
 * Two headers carry the whole auth model:
 *   Authorization: Bearer <INTERNAL_API_SECRET>  — authenticates *this app*
 *   X-Auth-Subject: <identity subject>           — says which user we vouched for
 *
 * That split is deliberate: the backend never re-verifies a user token, and
 * the identity provider can change without the backend knowing.
 */

import { NextResponse } from "next/server";

export type ApiResult<T = unknown> = {
  ok: boolean;
  status: number;
  data: T;
  requestId: string;
  retryAfter?: string;
  /** `X-Total-Count`: how many rows a list has in all. Older APIs send none. */
  total?: string;
};

const DEFAULT_TIMEOUT_MS = 25_000;

function baseUrl(): string {
  return process.env.AMS_API_URL ?? "http://127.0.0.1:8080";
}

const BAD_ADDRESS = "That address is not valid.";

/**
 * The full address of an ams-api path, or null when the path is not safe to
 * send.
 *
 * Every request made here carries this site's own credential, so the address
 * must be exactly the one the route wrote. `fetch` resolves dot segments and
 * turns a backslash into a slash, and a stray `?` or `#` ends the path early,
 * so a value that was not encoded could turn one route's call into another's.
 * Anything that would not arrive as written is refused.
 *
 * This is the backstop. A route still wraps each value it puts in a path in
 * `encodeURIComponent`: only the route knows where one name ends. No ams-api
 * path parameter accepts a slash, so refusing an encoded one loses nothing.
 */
export function amsApiUrl(path: string): string | null {
  // Only characters an encoded address is made of, one leading slash per
  // segment, and at most one query with no path inside it.
  if (
    !/^(?:\/[\w.~!$&'()*+,;=:@%-]+)+(?:\?[\w.~!$&'()*+,;=:@%-]*)?$/.test(path)
  )
    return null;
  for (const segment of path.split("?")[0].slice(1).split("/")) {
    let name: string;
    try {
      name = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (/^\.\.?$|[/\\\u0000-\u001f\u007f]/.test(name)) return null;
  }
  return `${baseUrl()}${path}`;
}

/**
 * Every request to ams-api. It carries this site's credential, so it goes to
 * that address only: an answer that points elsewhere is a failure, as if
 * nothing had answered. ams-api never sends one.
 */
function ask(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, { ...init, cache: "no-store", redirect: "error" });
}

/** What a caller gets back for a path that was refused, and never sent. */
function refusedAddress<T>(requestId: string): ApiResult<T> {
  return {
    ok: false,
    status: 400,
    data: { error: BAD_ADDRESS, code: "BAD_ADDRESS" } as T,
    requestId,
  };
}

export async function callAmsApi<T = unknown>(
  method: string,
  path: string,
  body: Record<string, unknown> | null,
  subject: string | null,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<ApiResult<T>> {
  const secret = process.env.AMS_INTERNAL_API_SECRET ?? "";
  const requestId = crypto.randomUUID();

  if (!secret) {
    return {
      ok: false,
      status: 503,
      data: {
        error: "AMS_INTERNAL_API_SECRET is not configured.",
        code: "SERVER_ERROR",
      } as T,
      requestId,
    };
  }
  const url = amsApiUrl(path);
  if (!url) return refusedAddress<T>(requestId);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    "X-Request-ID": requestId,
  };
  if (subject) headers["X-Auth-Subject"] = subject;
  if (body !== null) headers["Content-Type"] = "application/json";

  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(abort, timeoutMs);

  let receivedHeaders = false;
  try {
    const res = await ask(url, {
      method,
      headers,
      signal: controller.signal,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    receivedHeaders = true;
    const data =
      res.status === 204
        ? null
        : res.headers.get("content-type")?.includes("application/json")
          ? await res.json()
          : await res.text();
    if (controller.signal.aborted)
      throw new DOMException("Request aborted", "AbortError");
    return {
      ok: res.ok,
      status: res.status,
      data: data as T,
      requestId,
      retryAfter: res.headers.get("Retry-After") ?? undefined,
      total: res.headers.get("X-Total-Count") ?? undefined,
    };
  } catch (err) {
    // A timeout and a refused connection are different operational problems;
    // conflating them makes an outage harder to diagnose from logs alone.
    const aborted = controller.signal.aborted;
    return {
      ok: false,
      status: aborted ? 504 : 502,
      data: {
        error: aborted
          ? "Upstream request timed out. Delivery is unconfirmed; check the conversation and retry safely."
          : receivedHeaders
            ? "The API response was incomplete. Delivery is unconfirmed; retry safely."
            : "Cannot reach the API.",
        code: aborted
          ? "UPSTREAM_TIMEOUT"
          : receivedHeaders
            ? "UPSTREAM_UNCONFIRMED"
            : "UPSTREAM_UNREACHABLE",
      } as T,
      requestId,
    };
  } finally {
    signal?.removeEventListener("abort", abort);
    clearTimeout(timer);
  }
}

/**
 * JSON sent in pieces.
 *
 * Vercel refuses a function response over 4.5 MB unless it is streamed. At
 * 10,000 candidates the roster, the session list and the scoreboard all pass
 * that, so the lists that grow with the contest are written this way.
 */
export function streamedJson(data: unknown, total?: string): Response {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const CHUNK = 256 * 1024;
  let at = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(bytes.subarray(at, at + CHUNK));
        at += CHUNK;
        if (at >= bytes.length) controller.close();
      },
    }),
    {
      headers: {
        "Content-Type": "application/json",
        ...(total === undefined ? {} : { "X-Total-Count": total }),
      },
    },
  );
}

/** The named query parameters of a request, as `?a=1&b=2` or nothing. The API
 *  judges the values, and an older one ignores names it does not know. */
export function forwardedQuery(
  request: Request,
  names: readonly string[],
): string {
  const given = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const name of names) {
    const value = given.get(name);
    if (value) query.set(name, value);
  }
  return query.size ? `?${query}` : "";
}

/** Pass an upstream response straight through to the browser. */
export async function proxyToAmsApi(
  method: string,
  path: string,
  body: Record<string, unknown> | null,
  subject: string | null,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<NextResponse> {
  const res = await callAmsApi(
    method,
    path,
    body,
    subject,
    options.timeoutMs,
    options.signal,
  );
  if (res.status === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(res.data, {
    status: res.status,
    headers: {
      "X-Request-ID": res.requestId,
      ...(res.retryAfter ? { "Retry-After": res.retryAfter } : {}),
    },
  });
}

/**
 * The API's refusals, in words someone can act on.
 *
 * Only the handful a staff member can genuinely run into are rewritten.
 * Everything else is passed through untouched, because inventing friendly
 * text for an unknown failure is how a real error becomes invisible.
 *
 * `insufficient role` is the one that prompted this. It is the name of the
 * gate, not an account of what happened, and it rendered as a bare red line
 * on whatever page you were looking at — which reads like the page is broken
 * rather than like you are not allowed in. It is also what somebody sees the
 * first time they sign in to an environment where they have no membership:
 * accounts land as contestants by default, so an owner on one deployment is
 * a contestant on another until somebody says otherwise.
 */
const PLAINER: readonly [RegExp, string][] = [
  [
    /^insufficient role$/i,
    "Your account does not have access to this. If you should, ask an owner to check your role for this organization.",
  ],
  [
    /^not a member of this organization$/i,
    "Your account is not a member of this organization yet, so nothing here is available to it.",
  ],
  [
    /^user belongs to no organization$/i,
    "Your account is not attached to an organization.",
  ],
];

/** FastAPI reports errors as `{detail: "..."}`; the UI wants a plain string. */
export function errorMessage(
  data: unknown,
  fallback = "Something went wrong.",
): string {
  return plainer(rawErrorMessage(data, fallback));
}

function plainer(message: string): string {
  for (const [pattern, replacement] of PLAINER) {
    if (pattern.test(message.trim())) return replacement;
  }
  return message;
}

function rawErrorMessage(data: unknown, fallback: string): string {
  if (typeof data === "string" && data.trim()) return data;
  if (data && typeof data === "object") {
    const detail =
      (data as { detail?: unknown; error?: unknown }).detail ??
      (data as { error?: unknown }).error;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
  }
  return fallback;
}

/** Forward a file upload to ams-api.
 *
 * `callAmsApi` serialises JSON, which cannot carry a package. This streams
 * the multipart body through instead — and deliberately does *not* set
 * Content-Type, because the boundary parameter must survive from the
 * original FormData or the upstream parser rejects the body.
 */
export async function uploadToAmsApi<T = unknown>(
  path: string,
  form: FormData,
  subject: string | null,
  timeoutMs = 120_000,
): Promise<ApiResult<T>> {
  const secret = process.env.AMS_INTERNAL_API_SECRET ?? "";
  const requestId = crypto.randomUUID();

  if (!secret) {
    return {
      ok: false,
      status: 503,
      data: {
        error: "AMS_INTERNAL_API_SECRET is not configured.",
        code: "SERVER_ERROR",
      } as T,
      requestId,
    };
  }
  const url = amsApiUrl(path);
  if (!url) return refusedAddress<T>(requestId);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    "X-Request-ID": requestId,
  };
  if (subject) headers["X-Auth-Subject"] = subject;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await ask(url, {
      method: "POST",
      headers,
      body: form,
      signal: controller.signal,
    });
  } catch {
    const aborted = controller.signal.aborted;
    return {
      ok: false,
      status: aborted ? 504 : 502,
      data: {
        error: aborted ? "Upload timed out." : "Cannot reach the API.",
        code: aborted ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNREACHABLE",
      } as T,
      requestId,
    };
  } finally {
    clearTimeout(timer);
  }

  const contentType = res.headers.get("content-type") ?? "";
  const data = contentType.includes("application/json")
    ? ((await res.json()) as T)
    : ((await res.text()) as unknown as T);
  return { ok: res.ok, status: res.status, data, requestId };
}

/** Stream a file response through from ams-api.
 *
 * `callAmsApi` parses JSON, which a CSV export is not. This keeps the auth
 * headers in one place rather than hand-rolling `fetch` at each download
 * route — the duplication that motivated it was already drifting.
 *
 * The body is streamed through, since a large contest's CSV is past Vercel's
 * limit for a response sent whole, with the upstream's own
 * Content-Disposition, so the filename the API chose is the one the browser
 * uses.
 */
export async function downloadFromAmsApi(
  path: string,
  subject: string | null,
  fallbackFilename = "download",
  timeoutMs = 60_000,
): Promise<NextResponse> {
  const secret = process.env.AMS_INTERNAL_API_SECRET ?? "";
  if (!secret) {
    return NextResponse.json(
      { error: "Server is not configured." },
      { status: 503 },
    );
  }
  const url = amsApiUrl(path);
  if (!url) return NextResponse.json({ error: BAD_ADDRESS }, { status: 400 });

  const headers: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    "X-Request-ID": crypto.randomUUID(),
  };
  if (subject) headers["X-Auth-Subject"] = subject;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await ask(url, {
      headers,
      signal: controller.signal,
    });
  } catch {
    const aborted = controller.signal.aborted;
    return NextResponse.json(
      { error: aborted ? "The export timed out." : "Cannot reach the API." },
      { status: aborted ? 504 : 502 },
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    // Surface the upstream's reason where it gave one — "not a member of this
    // organization" is more use than "could not export".
    const body = await res.text();
    let message = "Could not produce the export.";
    try {
      message = (JSON.parse(body) as { detail?: string }).detail ?? message;
    } catch {
      /* not JSON; keep the generic message */
    }
    return NextResponse.json({ error: message }, { status: res.status });
  }

  return new NextResponse(res.body, {
    status: 200,
    headers: {
      "Content-Type":
        res.headers.get("content-type") ?? "text/csv; charset=utf-8",
      "Content-Disposition":
        res.headers.get("content-disposition") ??
        `attachment; filename="${fallbackFilename}"`,
      "Cache-Control": "no-store",
    },
  });
}

/** The bytes of a file ams-api sends, or the status and words of why not. */
async function bytesFromAmsApi(
  path: string,
  subject: string | null,
  timeoutMs = 20_000,
): Promise<
  | { ok: true; type: string; body: ArrayBuffer }
  // `error` is null when the API itself refused.
  | { ok: false; status: number; error: string | null }
> {
  const secret = process.env.AMS_INTERNAL_API_SECRET ?? "";
  if (!secret) return { ok: false, status: 503, error: "Server is not configured." };
  const url = amsApiUrl(path);
  if (!url) return { ok: false, status: 400, error: BAD_ADDRESS };
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    "X-Request-ID": crypto.randomUUID(),
  };
  if (subject) headers["X-Auth-Subject"] = subject;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await ask(url, {
      headers,
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status, error: null };
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    return { ok: true, type, body: await res.arrayBuffer() };
  } catch {
    return { ok: false, status: 502, error: "Cannot reach the API." };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A binary GET (a statement image), passed through byte for byte.
 *
 * Unlike `downloadFromAmsApi` this never names a file, and only the content
 * type and caching travel with it.
 */
export async function binaryFromAmsApi(
  path: string,
  subject: string | null,
): Promise<NextResponse> {
  const file = await bytesFromAmsApi(path, subject);
  if (!file.ok)
    return NextResponse.json({ error: file.error ?? "Not found." }, { status: file.status });
  // These bytes came out of an uploaded package and are served from the
  // console's own origin. An image type is kept so the preview's <img>
  // renders it; anything else is a download. An SVG is an image in an
  // <img> and a script-running document in its own tab, so it and anything
  // unrecognised are attachments: a subresource load ignores that, a
  // navigation saves the file instead of opening it. The sandboxing CSP
  // for this path is set in next.config.mjs, whose headers replace any
  // CSP set here.
  const image = /^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(file.type);
  const inline = image && file.type !== "image/svg+xml";
  return new NextResponse(file.body, {
    status: 200,
    headers: {
      "Content-Type": image ? file.type : "application/octet-stream",
      ...(inline ? {} : { "Content-Disposition": "attachment" }),
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * A photograph of a person: the student photo, the photos of a sitting, the
 * picture of a flag.
 *
 * Proxied rather than redirected to object storage on purpose. These are
 * identifiable people, nearly all of them students, and a presigned address
 * can be forwarded and outlives the account it came from. Behind this site,
 * access ends when the staff session does, so nothing is kept in the browser
 * either: the laptop in an exam room is shared.
 *
 * No picture is the ordinary case, and `missing` says it. Anything that is
 * not a photo format is refused instead of being served from this origin.
 */
export async function photoFromAmsApi(
  path: string,
  subject: string,
  { missing, failed }: { missing: string; failed: string },
): Promise<NextResponse> {
  const file = await bytesFromAmsApi(path, subject);
  if (!file.ok && file.error)
    return NextResponse.json({ error: file.error }, { status: file.status });
  if (!file.ok && file.status === 404)
    return NextResponse.json({ error: missing }, { status: 404 });
  if (!file.ok || !/^image\/(jpeg|png|webp)$/.test(file.type))
    return NextResponse.json({ error: failed }, { status: 502 });
  return new NextResponse(file.body, {
    status: 200,
    headers: {
      "Content-Type": file.type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
