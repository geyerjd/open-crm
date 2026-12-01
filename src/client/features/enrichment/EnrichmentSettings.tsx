import { useQuery } from "@tanstack/react-query";
import { QueryError } from "@/client/components/QueryState";
import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from "@/client/components/SettingsSection";
import { Skeleton } from "@/client/components/ui/skeleton";
import { enrichmentSettingsQueryOptions } from "@/client/features/enrichment/enrichmentQueries";
import { CodeBlock } from "@/client/features/settings/CodeBlock";
import { ConnectionBadge } from "@/client/features/settings/ConnectionStatus";
import { useCanManageWorkspace } from "@/client/features/settings/settingsQueries";
import {
  ENRICHMENT_PROVIDERS,
  ENRICHMENT_PROVIDER_NAMES,
} from "@/shared/enrichment";

/**
 * Settings → Connections → Enrichment: whether the gateway's Monid
 * capability is ready for contact and company lookups.
 */
export function EnrichmentSettings() {
  const query = useQuery(enrichmentSettingsQueryOptions());
  const canManage = useCanManageWorkspace();
  const settings = query.data;
  const status = settings?.providers[0];

  return (
    <SettingsSection
      title="Enrichment"
      description="Select contacts or companies in a list and choose Enrich to fill in what they are missing. Nothing is looked up until someone asks."
    >
      {query.isError ? (
        <QueryError
          error={query.error}
          fallback="The enrichment providers could not be loaded."
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      ) : (
        <SettingsCard>
          <SettingsRow
            label={ENRICHMENT_PROVIDER_NAMES[ENRICHMENT_PROVIDERS[0]]}
            description={
              <>
                Contact and company lookups run through Monid. Monid routes them
                to Context.dev, so the CRM keeps the same profiles, photos,
                logos and brand details without holding provider keys.
                {canManage && status?.setup ? (
                  <span className="mt-1 block">{status.setup}</span>
                ) : null}
              </>
            }
          >
            {status ? (
              <ConnectionBadge
                state={status.ready ? "connected" : "unconfigured"}
              />
            ) : (
              <Skeleton className="h-5 w-24" />
            )}
          </SettingsRow>
          {canManage && status?.command ? (
            <SettingsRow
              stacked
              label="Set Monid up"
              description="Run this where the CRM is deployed. The key stays on the Every App gateway."
            >
              <CodeBlock value={status.command} />
            </SettingsRow>
          ) : null}
        </SettingsCard>
      )}
    </SettingsSection>
  );
}
