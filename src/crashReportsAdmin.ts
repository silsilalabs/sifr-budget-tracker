/** One crash, with every time it happened counted together, as Settings shows it to the app owner. */
export interface CrashGroup {
  id: string;
  platform: "web" | "android";
  kind: string;
  error_name: string;
  message: string;
  stack: string;
  where_in_app: string;
  versions: string[];
  occurrences: number;
  first_seen: string;
  last_seen: string;
  status: "new" | "seen" | "fixed";
}

export interface CrashReportsBackend {
  /** True for people listed in qadr_app_admins. False when the table isn't there yet. */
  isOwner(): Promise<boolean>;
  list(): Promise<CrashGroup[]>;
  setStatus(id: string, status: CrashGroup["status"] | "deleted"): Promise<void>;
}

export function normalizeCrashGroup(row: Record<string, unknown>): CrashGroup {
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    id: text(row.id),
    platform: row.platform === "android" ? "android" : "web",
    kind: text(row.kind),
    error_name: text(row.error_name),
    message: text(row.message),
    stack: text(row.stack),
    where_in_app: text(row.where_in_app),
    versions: Array.isArray(row.versions) ? row.versions.filter((v): v is string => typeof v === "string") : [],
    occurrences: Number(row.occurrences) || 0,
    first_seen: text(row.first_seen),
    last_seen: text(row.last_seen),
    status: row.status === "seen" || row.status === "fixed" ? row.status : "new",
  };
}
