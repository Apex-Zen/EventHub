import { getResultPresentation } from "@/lib/scanner";
import type { ScanResult } from "@/components/gate-staff/scanner-types";
import { DetailList, MessageCard, StatusMark } from "@/components/shared/ui";

export function TicketResult({ result }: { result: ScanResult }) {
  const presentation = getResultPresentation(result);

  return (
    <div className={`result-view ${presentation.tone}`}>
      <StatusMark allowed={presentation.allowed} />
      <p className="result-label">{presentation.label}</p>
      <h2>{presentation.title}</h2>
      {presentation.details && <DetailList items={presentation.details} />}
      {presentation.message && (
        <MessageCard>
          <p>{presentation.message}</p>
        </MessageCard>
      )}
      {presentation.guidance && <p className="result-guidance">{presentation.guidance}</p>}
    </div>
  );
}
