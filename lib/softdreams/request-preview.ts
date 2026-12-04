import { SOFTDREAMS_APIS } from "./endpoints";

export type SoftdreamsApi = keyof typeof SOFTDREAMS_APIS;

export function softdreamsApiUrl(domain: string, api: SoftdreamsApi): string {
  return domain.replace(/\/+$/, "") + SOFTDREAMS_APIS[api].path;
}

export function formatSoftdreamsRequest(
  domain: string,
  api: SoftdreamsApi,
  body: object,
): string {
  const { method } = SOFTDREAMS_APIS[api];
  return `${method} ${softdreamsApiUrl(domain, api)}\nContent-Type: application/json\nAuthentication: •••••••• (tự sinh trên server)\n\n${JSON.stringify(body, null, 2)}`;
}
