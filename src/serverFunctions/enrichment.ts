import { createServerFn } from "@tanstack/react-start";
import { EnrichmentService } from "@/server/features/enrichment/services/EnrichmentService";
import { requireAuthenticatedContext } from "@/serverFunctions/middleware";
import { enrichRecordsSchema } from "@/types/schemas/enrichment";

// Any member enriches the records they select. Monid routes every lookup.

export const getEnrichmentSettings = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .handler(({ context }) =>
    EnrichmentService.getSettings(context.organizationId),
  );

export const enrichContacts = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(enrichRecordsSchema)
  .handler(({ data, context }) =>
    EnrichmentService.enrichContacts(context, data.ids),
  );

export const enrichCompanies = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(enrichRecordsSchema)
  .handler(({ data, context }) =>
    EnrichmentService.enrichCompanies(context, data.ids),
  );
