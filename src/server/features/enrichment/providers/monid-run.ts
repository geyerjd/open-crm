import { gatewayRefusal } from "@every-app/sdk/server";
import { z } from "zod";
import type { ProviderFetch } from "./gateway";
import type { Answer } from "./http";

const MONID_API = "https://api.monid.ai";
const POLL_DELAYS_MS = [250, 500, 1_000, 2_000, 4_000, 6_000, 8_000];
const TERMINAL_STATUSES = new Set([
  "COMPLETED",
  "FAILED",
  "BLOCKED",
  "STOPPED",
  "TIMED_OUT",
]);

const runSchema = z
  .object({
    runId: z.string().optional(),
    status: z.string().optional(),
    output: z.unknown().optional(),
    providerResponse: z
      .object({
        httpStatus: z.number().optional(),
        data: z.unknown().optional(),
        error: z.unknown().optional(),
      })
      .optional(),
  })
  .passthrough();
type MonidRun = z.infer<typeof runSchema>;

export type MonidInput = {
  body?: Record<string, unknown>;
  queryParams?: Record<string, unknown>;
  pathParams?: Record<string, unknown>;
};

async function request(
  fetcher: ProviderFetch,
  url: string,
  init: RequestInit,
): Promise<Answer> {
  let response: Response;
  try {
    response = await fetcher(url, {
      ...init,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return { ok: false, status: 0, body: null, refused: false };
  }
  if (await gatewayRefusal(response)) {
    return { ok: false, status: response.status, body: null, refused: true };
  }
  const body: unknown = await response.json().catch(() => null);
  return response.ok
    ? { ok: true, body, headers: response.headers }
    : { ok: false, status: response.status, body, refused: false };
}

function outputOf(run: MonidRun): unknown {
  return (
    run.providerResponse?.data ?? run.providerResponse?.error ?? run.output
  );
}

function terminalAnswer(run: MonidRun): Answer | null {
  if (!run.status || !TERMINAL_STATUSES.has(run.status)) return null;
  const status = run.providerResponse?.httpStatus ?? 200;
  const body = outputOf(run);
  if (run.status === "COMPLETED" && status < 400) {
    return { ok: true, body, headers: new Headers() };
  }
  return {
    ok: false,
    status: status >= 400 ? status : 502,
    body,
    refused: false,
  };
}

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Starts one paid Monid run and polls that exact run to completion. The start
 * request is never replayed after an ambiguous network failure.
 */
export async function runMonid(
  fetcher: ProviderFetch,
  provider: string,
  endpoint: string,
  input: MonidInput,
): Promise<Answer> {
  const started = await request(fetcher, `${MONID_API}/v1/run`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider, endpoint, input }),
  });
  if (!started.ok) return started;
  const initial = runSchema.safeParse(started.body);
  if (!initial.success) {
    return { ok: false, status: 502, body: started.body, refused: false };
  }
  const immediate = terminalAnswer(initial.data);
  if (immediate) return immediate;
  if (!initial.data.runId) {
    return { ok: false, status: 502, body: started.body, refused: false };
  }

  for (const delay of POLL_DELAYS_MS) {
    await pause(delay);
    const checked = await request(
      fetcher,
      `${MONID_API}/v1/runs/${encodeURIComponent(initial.data.runId)}`,
      { headers: { accept: "application/json" } },
    );
    if (!checked.ok) return checked;
    const run = runSchema.safeParse(checked.body);
    if (!run.success) {
      return { ok: false, status: 502, body: checked.body, refused: false };
    }
    const answer = terminalAnswer(run.data);
    if (answer) return answer;
  }
  return { ok: false, status: 0, body: null, refused: false };
}
