import { beforeEach, describe, expect, it, vi } from "vitest";

// Enrichment against a real database, with Monid's run envelope stubbed:
// what a run writes, what it leaves alone, and whose records it may touch.
const { database, answers, requests, storeImage } = await vi.hoisted(
  async () => {
    const { createSqliteTestDb } = await import("@/server/testing/testDb");
    return {
      database: await createSqliteTestDb(),
      answers: new Map<string, unknown>(),
      requests: [] as { provider: string; endpoint: string; input: unknown }[],
      storeImage: vi.fn<(...args: string[]) => Promise<string | null>>(),
    };
  },
);
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/db", () => ({ db: database.db }));
vi.mock("@/db/runBatch", () => database.runBatchModule);
vi.mock("@/server/lib/images", () => ({ storeImage }));
vi.mock("../providers/gateway", () => ({
  providerStatus: (provider: string) =>
    Promise.resolve({ provider, ready: true, setup: null, command: null }),
  providerFetch: () =>
    Promise.resolve(async (_url: string, init?: RequestInit) => {
      if (typeof init?.body !== "string") throw new Error("Missing run body");
      const parsed: unknown = JSON.parse(init.body);
      if (typeof parsed !== "object" || parsed === null) {
        throw new Error("Invalid run body");
      }
      const provider: unknown = Reflect.get(parsed, "provider");
      const endpoint: unknown = Reflect.get(parsed, "endpoint");
      const input: unknown = Reflect.get(parsed, "input");
      if (typeof provider !== "string" || typeof endpoint !== "string") {
        throw new Error("Invalid run target");
      }
      const request = { provider, endpoint, input };
      requests.push(request);
      return Response.json({
        runId: `run-${requests.length}`,
        status: "COMPLETED",
        providerResponse: {
          httpStatus: 200,
          data: answers.get(request.endpoint) ?? null,
        },
      });
    }),
}));

import { CompanyService } from "@/server/features/companies/services/CompanyService";
import { ContactService } from "@/server/features/contacts/services/ContactService";
import { EnrichmentService } from "./EnrichmentService";

const A = { organizationId: "org_a", userId: "user_a" };
const B = { organizationId: "org_b", userId: "user_b" };
const PERSON = "/people/enrich";
const BRAND = "/brand/retrieve";

const contactRow = async (id: string) =>
  (
    await database.rows(
      `SELECT title, linkedin_url, image_url FROM contact WHERE id = '${id}'`,
    )
  )[0];

describe("EnrichmentService", () => {
  beforeEach(async () => {
    await database.exec(`DELETE FROM organization; DELETE FROM "user";`);
    await database.seedTwoOrganizations();
    answers.clear();
    requests.length = 0;
    storeImage.mockResolvedValue(null);
  });

  it("routes a contact through Monid and fills only blanks", async () => {
    const ana = await ContactService.createContact(A.organizationId, {
      firstName: "Ana",
      email: "ana@acme.com",
      title: "Founder",
    });
    answers.set(PERSON, {
      match: {
        status: "candidate",
        score: 90,
        person: {
          avatar_url: null,
          social_urls: ["https://linkedin.com/in/ana-zed/"],
          current_role: { title: "Chief Executive" },
        },
      },
    });

    const run = await EnrichmentService.enrichContacts(A, [ana.id]);

    expect(run).toEqual({
      provider: "monid",
      results: [{ id: ana.id, outcome: "enriched", reason: null }],
    });
    expect(requests[0]).toMatchObject({
      provider: "context.dev",
      endpoint: PERSON,
      input: { body: { email: "ana@acme.com" } },
    });
    expect(await contactRow(ana.id)).toMatchObject({
      title: "Founder",
      linkedin_url: "https://linkedin.com/in/ana-zed/",
    });
    expect(
      await database.rows(
        `SELECT subject, body, created_by_id FROM activity WHERE type = 'ENRICHMENT' AND contact_id = '${ana.id}'`,
      ),
    ).toMatchObject([
      {
        subject: "Enriched with Monid",
        body: "Filled in LinkedIn.",
        created_by_id: "user_a",
      },
    ]);
  });

  it("never looks up or writes another organization's record", async () => {
    const bo = await ContactService.createContact(B.organizationId, {
      firstName: "Bo",
      email: "bo@other.com",
    });

    const run = await EnrichmentService.enrichContacts(A, [bo.id]);

    expect(run.results).toEqual([
      { id: bo.id, outcome: "skipped", reason: "It no longer exists." },
    ]);
    expect(requests).toEqual([]);
    expect(await contactRow(bo.id)).toMatchObject({ title: null });
  });

  it("reports a Context.dev miss and leaves the contact alone", async () => {
    const ana = await ContactService.createContact(A.organizationId, {
      firstName: "Ana",
      email: "ana@acme.com",
    });
    answers.set(PERSON, { match: null });

    const run = await EnrichmentService.enrichContacts(A, [ana.id]);

    expect(run.results).toEqual([
      {
        id: ana.id,
        outcome: "skipped",
        reason: "Monid found no firm Context.dev match.",
      },
    ]);
    expect(await database.rows(`SELECT id FROM activity`)).toEqual([]);
  });

  it("does not spend a lookup on Treg's unsupported first-name-only case", async () => {
    const ana = await ContactService.createContact(A.organizationId, {
      firstName: "Ana",
    });

    const run = await EnrichmentService.enrichContacts(A, [ana.id]);

    expect(run.results[0]).toMatchObject({
      outcome: "skipped",
      reason:
        "Monid needs an email address, LinkedIn profile, or full name to look up this contact.",
    });
    expect(requests).toEqual([]);
  });

  it("stores Context.dev's photograph as the CRM's own copy, or not at all", async () => {
    const [ana, cy] = await Promise.all(
      ["ana@acme.com", "cy@acme.com"].map((email) =>
        ContactService.createContact(A.organizationId, {
          firstName: "A",
          email,
        }),
      ),
    );
    answers.set(PERSON, {
      match: {
        status: "candidate",
        score: 90,
        person: {
          avatar_url: "https://media.licdn.com/photo.jpg",
          social_urls: [],
          current_role: null,
        },
      },
    });
    storeImage.mockImplementation((_org, name) =>
      Promise.resolve(
        name.includes(ana.id) ? "/api/images/org_a/photo.jpg" : null,
      ),
    );

    const run = await EnrichmentService.enrichContacts(A, [ana.id, cy.id]);

    expect(run.results.map((result) => result.outcome)).toEqual([
      "enriched",
      "nothing",
    ]);
    expect(await contactRow(ana.id)).toMatchObject({
      image_url: "/api/images/org_a/photo.jpg",
    });
    expect(await contactRow(cy.id)).toMatchObject({ image_url: null });
  });

  it("routes a company through Monid and fills its brand", async () => {
    const acme = await CompanyService.createCompany(A.organizationId, {
      name: "acme.com",
      domain: "acme.com",
    });
    await database.exec(
      `UPDATE company SET industry = 'Anvils' WHERE id = '${acme.id}'`,
    );
    answers.set(BRAND, {
      brand: {
        title: "Acme",
        description: "Makes anvils.",
        industries: { eic: [{ industry: "Manufacturing" }] },
        logos: [
          {
            url: "https://media.brand.dev/logo.png",
            type: "logo",
            mode: "light",
          },
        ],
      },
    });

    const run = await EnrichmentService.enrichCompanies(A, [acme.id]);

    expect(run.provider).toBe("monid");
    expect(requests[0]).toMatchObject({
      provider: "context.dev",
      endpoint: BRAND,
      input: { queryParams: { domain: "acme.com" } },
    });
    expect(
      await database.rows(
        `SELECT name, description, industry, logo_url FROM company WHERE id = '${acme.id}'`,
      ),
    ).toMatchObject([
      {
        name: "Acme",
        description: "Makes anvils.",
        industry: "Anvils",
        logo_url: "https://media.brand.dev/logo.png",
      },
    ]);
  });
});
