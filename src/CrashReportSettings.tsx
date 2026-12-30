import { useCallback, useEffect, useState } from "react";
import { Check, Copy, RefreshCw, Trash2 } from "lucide-react";
import { Button, Switch } from "@silsilalabs/ui";
import { crashReportsEnabled, setCrashReportsEnabled } from "./crashReporter";
import type { CrashGroup, CrashReportsBackend } from "./crashReportsAdmin";
import { formatDate } from "./dates";
import { confirmDialog } from "./dialogStore";
import { errorMessage, uaeToday } from "./domain";
import { translateText as uiText } from "./i18n";

const day = (iso: string) => (iso ? formatDate(uaeToday(new Date(iso))) : "");

function details(group: CrashGroup): string {
  return [
    `${group.error_name}: ${group.message}`,
    `${group.platform} · ${group.kind}${group.where_in_app ? ` · ${group.where_in_app}` : ""}`,
    `Versions: ${group.versions.join(", ")}`,
    "",
    group.stack,
  ].join("\n");
}

/**
 * Settings > Crash reports. Everyone gets the switch. The app owner (listed in
 * qadr_app_admins) also sees the crashes people's devices sent.
 */
export function CrashReportSettings({
  api,
  signedIn,
}: {
  api: CrashReportsBackend | undefined;
  signedIn: boolean;
}) {
  const [enabled, setEnabled] = useState(crashReportsEnabled);
  const [owner, setOwner] = useState(false);
  const [groups, setGroups] = useState<CrashGroup[] | null>(null);
  const [showFixed, setShowFixed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    if (!api || !signedIn) return;
    setError("");
    try {
      if (!(await api.isOwner())) return setOwner(false);
      setOwner(true);
      setGroups(await api.list());
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [api, signedIn]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(group: CrashGroup, status: CrashGroup["status"] | "deleted") {
    if (!api || busy) return;
    if (
      status === "deleted" &&
      !(await confirmDialog({
        title: uiText("Delete this crash report?"),
        message: uiText("If it happens again, it comes back as a new crash."),
        confirmLabel: uiText("Delete"),
        tone: "danger",
      }))
    )
      return;
    setBusy(group.id);
    setError("");
    try {
      await api.setStatus(group.id, status);
      setGroups((list) =>
        status === "deleted"
          ? (list ?? []).filter((g) => g.id !== group.id)
          : (list ?? []).map((g) => (g.id === group.id ? { ...g, status } : g)),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy("");
    }
  }

  const visible = (groups ?? []).filter((g) => showFixed || g.status !== "fixed");
  const fixedCount = (groups ?? []).filter((g) => g.status === "fixed").length;

  return (
    <div className="crash-log">
      <div className="crash-log-switch">
        <span>{uiText("Send crash reports")}</span>
        <Switch
          aria-label={uiText("Send crash reports")}
          isSelected={enabled}
          onChange={(on) => {
            setCrashReportsEnabled(on);
            setEnabled(on);
          }}
        />
      </div>
      <p className="muted small">
        {uiText(
          "When {app} crashes, it sends the type of error, the page you were on and the app version. Reports never include your account, email, amounts, payees or messages, and can't be linked to you.",
        )}
      </p>

      {owner && (
        <>
          <div className="settings-actions">
            <Button variant="secondary" size="sm" leadingIcon={RefreshCw} onClick={() => void load()}>
              {uiText("Refresh")}
            </Button>
            {fixedCount > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setShowFixed((v) => !v)}>
                {showFixed ? uiText("Hide fixed") : uiText("Show fixed ({n})").replace("{n}", String(fixedCount))}
              </Button>
            )}
          </div>
          {error && <p className="error-text">{error}</p>}
          {groups && !visible.length && <p className="muted small">{uiText("No crashes reported. Nice.")}</p>}
          <div className="crash-log-list">
          {visible.map((g) => (
            <details key={g.id} className="crash-details">
              <summary>
                <strong>{g.status === "new" ? `● ${uiText("New")} · ` : g.status === "fixed" ? `✓ ${uiText("Fixed")} · ` : ""}</strong>
                <span dir="ltr">
                  {g.error_name}: {g.message}
                </span>
                <span className="muted small">
                  {" "}
                  · {g.platform === "android" ? "Android" : uiText("Website")}
                  {g.where_in_app ? ` · ${g.where_in_app}` : ""} ·{" "}
                  {uiText("{n} times").replace("{n}", String(g.occurrences))} · {uiText("last {date}").replace("{date}", day(g.last_seen))}
                </span>
              </summary>
              <pre dir="ltr">{details(g)}</pre>
              <div className="settings-actions">
                {g.status !== "fixed" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={Check}
                    disabled={busy === g.id}
                    onClick={() => void change(g, "fixed")}
                  >
                    {uiText("Mark fixed")}
                  </Button>
                )}
                {g.status === "new" && (
                  <Button variant="ghost" size="sm" disabled={busy === g.id} onClick={() => void change(g, "seen")}>
                    {uiText("Mark seen")}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={Copy}
                  onClick={() =>
                    void navigator.clipboard?.writeText(details(g)).then(() => setCopied(g.id), () => setCopied(""))
                  }
                >
                  {copied === g.id ? uiText("Copied") : uiText("Copy details")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={Trash2}
                  disabled={busy === g.id}
                  onClick={() => void change(g, "deleted")}
                >
                  {uiText("Delete")}
                </Button>
              </div>
            </details>
          ))}
          </div>
        </>
      )}
    </div>
  );
}
