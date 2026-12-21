import { useSystemSettings } from "./useSystemSettings";
import { entityReportLetterhead, reportLetterhead } from "../utils/reportLetterhead";

export function useReportLetterhead(entityName?: string) {
  const { orgInfo, settingsReady } = useSystemSettings();
  if (entityName !== undefined) return entityReportLetterhead(entityName, settingsReady ? orgInfo : undefined);
  return settingsReady ? reportLetterhead(orgInfo) : undefined;
}
