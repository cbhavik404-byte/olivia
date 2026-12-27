import { apiFetch } from "./accessService";

export interface AuditLogInput {
  actionType: string;
  target?: string;
  status?: string;
  confirmedByUser?: boolean;
  details?: string;
  metadata?: any;
}

export async function recordAuditLog(entry: AuditLogInput): Promise<void> {
  try {
    await apiFetch("/api/audit-logs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actionType: entry.actionType,
        target: entry.target || "",
        status: entry.status || "executed",
        description: entry.details || "",
        metadata: {
          confirmedByUser: Boolean(entry.confirmedByUser),
          ...(entry.metadata || {}),
        },
      }),
    });
  } catch {}
}

export async function fetchAuditLogs(limit: number = 50): Promise<any[]> {
  try {
    const res = await apiFetch(`/api/audit-logs?limit=${limit}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.logs) ? data.logs : [];
  } catch {
    return [];
  }
}
