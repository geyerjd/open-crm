import { afterEach, describe, expect, it, vi } from "vitest";
import { runMonid } from "./monid-run";

describe("runMonid", () => {
  afterEach(() => vi.useRealTimers());

  it("starts one run and polls that run to completion", async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ runId: "run_1", status: "RUNNING" }),
      )
      .mockResolvedValueOnce(
        Response.json({
          runId: "run_1",
          status: "COMPLETED",
          providerResponse: { httpStatus: 200, data: { match: true } },
        }),
      );

    const pending = runMonid(fetcher, "context.dev", "/people/enrich", {
      body: { email: "ana@example.com" },
    });
    await vi.advanceTimersByTimeAsync(250);

    await expect(pending).resolves.toMatchObject({
      ok: true,
      body: { match: true },
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0]?.[0]).toBe("https://api.monid.ai/v1/run");
    expect(fetcher.mock.calls[1]?.[0]).toBe(
      "https://api.monid.ai/v1/runs/run_1",
    );
  });

  it("returns an ambiguous start failure without replaying a paid run", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("reset"));

    await expect(
      runMonid(fetcher, "context.dev", "/brand/retrieve", {
        queryParams: { domain: "example.com" },
      }),
    ).resolves.toMatchObject({ ok: false, status: 0 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("preserves the provider's HTTP failure", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        runId: "run_2",
        status: "COMPLETED",
        providerResponse: {
          httpStatus: 404,
          error: { error_code: "NOT_FOUND" },
        },
      }),
    );

    await expect(
      runMonid(fetcher, "context.dev", "/brand/retrieve", {
        queryParams: { domain: "missing.example" },
      }),
    ).resolves.toMatchObject({
      ok: false,
      status: 404,
      body: { error_code: "NOT_FOUND" },
    });
  });
});
