import { Button, IconButton, Switch, TextField } from "@silsilalabs/ui";
import { CalendarClock, X } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { money, uaeToday, type Category, type Ledger } from "./domain";
import { formatDate } from "./dates";
import { getCurrencyDecimals, parseCurrencyMinor } from "./currency";
import { convertAmountToReporting } from "./multiCurrency";
import { translateText as uiText, useLocale } from "./i18n";
import { currentLocale } from "./localeState";
import { Panel, PanelBody, PanelHeading } from "./ui/Card";
import { SelectField } from "./ui/SelectField";
import { CategoryOptions } from "./CategoryOptions";
import { CATEGORY_EMPTY_LABELS } from "./categoryOptions";
import { isBackdropClick } from "./ui/backdropClick";
import {
  buildUntilPayday,
  checkPurchase,
  parseUntilPaydaySettings,
  type PurchaseCheck,
  type UntilPaydaySettings,
  type UntilPaydaySummary,
} from "./untilPayday";
import type { QuickAddDraft } from "./quickAddLogic";
import { platformBridge } from "./mobile/platformBridge";
import type { WorkspacePending } from "./WorkspacePlaceholder";
import type { WorkspaceSection } from "./workspaceData";

const SETTINGS_KEY = "qadr.untilPayday";
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedSettings: UntilPaydaySettings = parseUntilPaydaySettings(null);

function readSettings(): UntilPaydaySettings {
  let raw: string | null = null;
  try { raw = localStorage.getItem(SETTINGS_KEY); } catch { /* storage unavailable */ }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try { cachedSettings = parseUntilPaydaySettings(raw ? JSON.parse(raw) : null); }
    catch { cachedSettings = parseUntilPaydaySettings(null); }
  }
  return cachedSettings;
}

function saveSettings(next: UntilPaydaySettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* memory only */ }
  cachedRaw = undefined;
  cachedSettings = next;
  for (const l of listeners) l();
}

/** Payday settings live on this device. */
export function useUntilPaydaySettings(): [UntilPaydaySettings, (next: UntilPaydaySettings) => void] {
  const settings = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    readSettings,
    readSettings,
  );
  return [settings, saveSettings];
}

export function useUntilPayday(ledger: Ledger, enabled = true, fxRevision = 0): UntilPaydaySummary | null {
  const [settings] = useUntilPaydaySettings();
  const todayIso = uaeToday();
  return useMemo(
    () => (enabled ? buildUntilPayday(ledger, todayIso, settings) : null),
    [enabled, ledger, todayIso, settings, fxRevision],
  );
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

function daysToPayday(summary: UntilPaydaySummary): string {
  const n = summary.daysLeft;
  // Arabic counts 2 and 3 to 10 differently from 11 and up.
  if (currentLocale === "ar" && n === 2) return "يومان حتى الراتب";
  if (currentLocale === "ar" && n >= 3 && n <= 10) return `${n} أيام حتى الراتب`;
  return n === 1
    ? uiText("1 day to payday")
    : fill(uiText("{n} days to payday"), { n: summary.daysLeft });
}

function paydayLine(summary: UntilPaydaySummary): string {
  const date = formatDate(summary.payday);
  if (summary.paydaySource === "guess") return fill(uiText("Payday guessed as {date}"), { date });
  return fill(uiText("Payday {date}"), { date });
}

/**
 * Loads the parts the figure needs (recurring bills, goals) once the card is
 * near the screen, the same way the other Home cards do, so opening Home still
 * reads only the core workspace.
 */
function useSectionsReady(
  near: React.RefObject<HTMLDivElement | null>,
  sectionPending?: (part: WorkspaceSection) => WorkspacePending | null,
  onRequestSection?: (part: WorkspaceSection) => void,
): boolean {
  const recurring = sectionPending?.("recurring") ?? null;
  const goals = sectionPending?.("goals") ?? null;
  const waiting = Boolean(recurring || goals);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!waiting || seen || !near.current) return;
    if (!("IntersectionObserver" in window)) { setSeen(true); return; }
    const observer = new IntersectionObserver(([item]) => {
      if (item.isIntersecting) { setSeen(true); observer.disconnect(); }
    }, { rootMargin: "120px" });
    observer.observe(near.current);
    return () => observer.disconnect();
  }, [waiting, seen, near]);
  useEffect(() => {
    if (!seen) return;
    if (recurring?.kind === "loading") onRequestSection?.("recurring");
    if (goals?.kind === "loading") onRequestSection?.("goals");
  }, [seen, recurring?.kind, goals?.kind, onRequestSection]);
  return !waiting;
}

export function UntilPaydayCard({
  ledger,
  categories,
  hidden,
  fxRevision,
  sectionPending,
  onRequestSection,
  onAddExpense,
  mobile = false,
}: {
  ledger: Ledger;
  categories?: readonly Category[];
  hidden: boolean;
  fxRevision?: number;
  sectionPending?: (part: WorkspaceSection) => WorkspacePending | null;
  onRequestSection?: (part: WorkspaceSection) => void;
  onAddExpense: (draft: Partial<QuickAddDraft>) => void;
  mobile?: boolean;
}) {
  useLocale();
  const near = useRef<HTMLDivElement>(null);
  const ready = useSectionsReady(near, sectionPending, onRequestSection);
  const summary = useUntilPayday(ledger, ready, fxRevision);
  const [open, setOpen] = useState(false);
  const fmt = (v: number) => (hidden ? "••••••" : money(v, summary?.currency));
  const locale = currentLocale;
  usePaydayWidget(summary, hidden, locale === "ar" ? "ar" : "en");

  let body: ReactNode;
  if (!summary) {
    body = <p className="muted small">{uiText("Loading…")}</p>;
  } else {
    body = (
      <>
        {summary.free > 0 ? (
          <p className="payday-figure">
            <strong>{fmt(summary.daily)}</strong> <span className="muted">{uiText("a day")}</span>
          </p>
        ) : (
          <p className="payday-figure is-short">
            <strong>{fmt(-summary.free)}</strong> <span className="muted">{uiText("short before payday")}</span>
          </p>
        )}
        <p className="muted small">{daysToPayday(summary)} · {paydayLine(summary)}</p>
        {summary.budget && (
          <p className="muted small payday-budget-line">
            {summary.budget.left >= 0
              ? fill(uiText("Budgets: {left} left, {daily} a day until month end"), {
                  left: fmt(summary.budget.left),
                  daily: fmt(summary.budget.daily),
                })
              : fill(uiText("Budgets: {over} over this month"), { over: fmt(-summary.budget.left) })}
          </p>
        )}
      </>
    );
  }

  return (
    <div ref={near}>
    <Panel className={`payday-card${mobile ? " is-mobile" : ""}`} aria-labelledby="payday-card-title">
      <PanelHeading>
        <h2 id="payday-card-title"><CalendarClock size={16} aria-hidden /> {uiText("Until payday")}</h2>
        <Button variant="secondary" size="sm" disabled={!summary} onClick={() => setOpen(true)}>
          {uiText("Can I afford this?")}
        </Button>
      </PanelHeading>
      <PanelBody>{body}</PanelBody>
    </Panel>
      {open && summary && (
        <AffordCheckDialog
          summary={summary}
          categories={categories ?? ledger.categories}
          hidden={hidden}
          onClose={() => setOpen(false)}
          onAddExpense={(draft) => {
            setOpen(false);
            onAddExpense(draft);
          }}
        />
      )}
    </div>
  );
}

/** Keeps the Android home screen widget in step with the card. */
function usePaydayWidget(summary: UntilPaydaySummary | null, hidden: boolean, locale: "en" | "ar") {
  useEffect(() => {
    if (!summary || !platformBridge.isNativePlatform()) return;
    const short = summary.free <= 0;
    void platformBridge.setPaydayWidget({
      computedOn: summary.today,
      payday: summary.payday,
      free: summary.free,
      daily: summary.daily,
      currency: summary.currency,
      decimals: getCurrencyDecimals(summary.currency),
      hidden,
      locale,
      figureText: hidden ? "" : money(short ? -summary.free : summary.daily, summary.currency),
    });
  }, [summary, hidden, locale]);
}

function verdictTitle(check: PurchaseCheck): string {
  switch (check.verdict) {
    case "yes": return uiText("Yes, you can afford it");
    case "tight": return uiText("Yes, but the next days get tighter");
    case "goals": return uiText("Only with your goals money");
    case "notYet": return uiText("Not before payday");
  }
}

export function AffordCheckDialog({
  summary,
  categories,
  hidden,
  onClose,
  onAddExpense,
}: {
  summary: UntilPaydaySummary;
  categories: readonly Category[];
  hidden: boolean;
  onClose: () => void;
  onAddExpense: (draft: Partial<QuickAddDraft>) => void;
}) {
  useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const [priceText, setPriceText] = useState("");
  const [what, setWhat] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [showWhy, setShowWhy] = useState(false);
  const [settings, setSettings] = useUntilPaydaySettings();
  const [cushionText, setCushionText] = useState(settings.cushion ? String(settings.cushion / 10 ** getCurrencyDecimals(summary.currency)) : "");
  const currency = summary.currency;
  const fmt = (v: number) => (hidden ? "••••••" : money(v, currency));

  useEffect(() => {
    dialog.current?.showModal();
    priceRef.current?.focus();
  }, []);

  const price = useMemo(() => {
    if (!priceText.trim()) return 0;
    try { return Math.max(0, parseCurrencyMinor(priceText, currency)); } catch { return null; }
  }, [priceText, currency]);
  const check = price ? checkPurchase(summary, price, categoryId || null) : null;

  let detail: string | null = null;
  if (check) {
    if (check.verdict === "tight") {
      detail = fill(uiText("≈ {amount} a day less than you usually spend"), { amount: fmt(check.belowUsualBy) });
    } else if (check.verdict === "goals") {
      detail = fill(uiText("You'd be {amount} short and would need to take it from money set aside for goals."), {
        amount: fmt(check.shortBy),
      });
    } else if (check.verdict === "notYet") {
      detail = check.possibleOn
        ? fill(uiText("{amount} short. You could on {date}, after your pay arrives."), {
            amount: fmt(check.shortBy),
            date: formatDate(check.possibleOn),
          })
        : fill(uiText("{amount} short, and your next pay alone won't cover it."), { amount: fmt(check.shortBy) });
    }
  }

  const commitCushion = (text: string) => {
    let minor = 0;
    try { minor = text.trim() ? Math.max(0, parseCurrencyMinor(text, currency)) : 0; } catch { return; }
    if (minor !== settings.cushion) setSettings({ ...settings, cushion: minor });
  };

  return (
    <dialog
      ref={dialog}
      className="modal afford-modal"
      aria-labelledby="afford-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (isBackdropClick(e)) onClose(); }}
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{uiText("UNTIL PAYDAY")} · {currency}</span>
          <h2 id="afford-title">{uiText("Can I afford this?")}</h2>
        </div>
        <IconButton icon={X} label={uiText("Close")} variant="text" size="sm" type="button" onClick={onClose} />
      </div>
      <form
        className="afford-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!price) return;
          onAddExpense({ type: "expense", amount: priceText.trim(), currency, categoryId, payee: what.trim() });
        }}
      >
        <TextField
          label={<>{uiText("Price")} ({currency})</>}
          ref={priceRef}
          inputMode="decimal"
          name="price"
          value={priceText}
          error={price === null ? uiText("Enter an amount like 45 or 45.50.") : undefined}
          onChange={(e) => setPriceText(e.target.value)}
        />
        <div className="form-row">
          <TextField
            label={uiText("What is it? (optional)")}
            name="what"
            value={what}
            onChange={(e) => setWhat(e.target.value)}
          />
          <SelectField
            label={uiText("Category (optional)")}
            name="category_id"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">{uiText(CATEGORY_EMPTY_LABELS.none)}</option>
            <CategoryOptions categories={categories} includeOwned={false} />
          </SelectField>
        </div>

        <section className={`afford-result${check ? ` is-${check.verdict}` : ""}`} aria-live="polite">
          {check ? <p className="afford-verdict">{verdictTitle(check)}</p> : (
            <p className="muted small">{uiText("Type a price to see what it does to your daily amount until payday.")}</p>
          )}
          <div className="afford-compare">
            <div>
              <span className="muted small">{uiText("Each day now")}</span>
              <strong>{summary.free > 0 ? fmt(summary.daily) : fmt(0)}</strong>
            </div>
            <div>
              <span className="muted small">{uiText("After this")}</span>
              <strong>{check ? fmt(check.dailyAfter) : "—"}</strong>
            </div>
          </div>
          {detail && <p className="small">{detail}</p>}
          <p className="muted small">{daysToPayday(summary)} · {paydayLine(summary)}</p>
          {check?.budget && (
            <p className="small payday-budget-line">
              {check.budget.category
                ? check.budget.category.remainingAfter >= 0
                  ? fill(uiText("Leaves {amount} in {category}"), {
                      amount: fmt(check.budget.category.remainingAfter),
                      category: check.budget.category.name,
                    })
                  : fill(uiText("{amount} over your {category} budget"), {
                      amount: fmt(-check.budget.category.remainingAfter),
                      category: check.budget.category.name,
                    })
                : check.budget.categoryUnbudgeted
                  ? uiText("This category has no budget this month.")
                  : check.budget.leftAfter >= 0
                    ? fill(uiText("Budgets after this: {left} left, {daily} a day until month end"), {
                        left: fmt(check.budget.leftAfter),
                        daily: fmt(check.budget.dailyAfter),
                      })
                    : fill(uiText("Budgets after this: {over} over this month"), { over: fmt(-check.budget.leftAfter) })}
            </p>
          )}
          {summary.budget?.mostlyUnbudgeted && (
            <p className="muted small">{uiText("Most of your spending this month has no budget, so the budget figure leaves a lot out.")}</p>
          )}
        </section>

        <Button variant="text" size="sm" type="button" aria-expanded={showWhy} onClick={() => setShowWhy((v) => !v)}>
          {showWhy ? uiText("Hide how this is worked out") : uiText("Why?")}
        </Button>
        {showWhy && (
          <div className="afford-why">
            <dl className="afford-breakdown">
              {summary.accounts.filter((a) => a.kind === "cash").map((a) => (
                <div key={a.account.id}><dt>{a.account.name}</dt><dd>{fmt(a.amount)}</dd></div>
              ))}
              {summary.accounts.filter((a) => a.kind === "card").map((a) => (
                <div key={a.account.id}><dt>{fill(uiText("Owed on {name}"), { name: a.account.name })}</dt><dd>−{fmt(a.amount)}</dd></div>
              ))}
              {summary.recordedAhead > 0 && (
                <div><dt>{uiText("Already recorded for later dates")}</dt><dd>−{fmt(summary.recordedAhead)}</dd></div>
              )}
              {summary.bills.map((b) => (
                <div key={`${b.scheduleId}:${b.date}`}>
                  <dt>{b.name} · {b.overdue ? uiText("overdue") : formatDate(b.date)}</dt>
                  <dd>−{b.low !== b.high ? "≈ " : ""}{fmt(b.amount)}</dd>
                </div>
              ))}
              {summary.goals.map((g) => (
                <div key={`${g.goalId}:${g.kind}`}>
                  <dt>{fill(uiText(g.kind === "held" ? "Saved for {name}" : "To set aside for {name}"), { name: g.name })}</dt>
                  <dd>−{fmt(g.amount)}</dd>
                </div>
              ))}
              {summary.cushion > 0 && <div><dt>{uiText("Cushion")}</dt><dd>−{fmt(summary.cushion)}</dd></div>}
              <div className="is-total">
                <dt>{uiText("Free to spend until payday")}</dt>
                <dd>{summary.estimatedFx ? "≈ " : ""}{fmt(summary.free)}</dd>
              </div>
            </dl>
            {summary.usualDay !== null && (
              <p className="muted small">{fill(uiText("You usually spend ≈ {amount} a day on everyday things."), { amount: fmt(summary.usualDay) })}</p>
            )}
            {summary.missingRates.length > 0 && (
              <p className="muted small">{fill(uiText("Left out, no exchange rate yet: {names}"), { names: summary.missingRates.join(", ") })}</p>
            )}
            {summary.paydaySource === "guess" && (
              <p className="muted small">{uiText("Add your salary as a recurring income, or pick your payday below, so the date is right.")}</p>
            )}
            <div className="form-row">
              <SelectField
                label={uiText("Payday")}
                name="payday_day"
                value={settings.paydayDay ? String(settings.paydayDay) : ""}
                onChange={(e) => setSettings({ ...settings, paydayDay: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{uiText("From my salary schedule")}</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={String(d)}>{fill(uiText("Day {n} of the month"), { n: d })}</option>
                ))}
              </SelectField>
              <TextField
                label={<>{uiText("Cushion to keep")} ({currency})</>}
                inputMode="decimal"
                name="cushion"
                value={cushionText}
                onChange={(e) => setCushionText(e.target.value)}
                onBlur={() => commitCushion(cushionText)}
              />
            </div>
            <div className="afford-switch">
              <span>{uiText("Count savings accounts as money to spend")}</span>
              <Switch
                aria-label={uiText("Count savings accounts as money to spend")}
                isSelected={settings.includeSavings}
                onChange={(on) => setSettings({ ...settings, includeSavings: on })}
              />
            </div>
          </div>
        )}

        <div className="modal-actions">
          <Button variant="secondary" type="button" onClick={onClose}>{uiText("Close")}</Button>
          <Button variant="primary" type="submit" disabled={!price}>{uiText("Add as expense")}</Button>
        </div>
      </form>
    </dialog>
  );
}

/** One line under Quick Add's amount: what this expense does to the daily amount. */
export function PaydayHint({
  ledger,
  amountText,
  currency,
  hidden = false,
}: {
  ledger: Ledger;
  amountText: string;
  currency: string;
  hidden?: boolean;
}) {
  useLocale();
  const summary = useUntilPayday(ledger, true);
  if (!summary || hidden || !amountText.trim()) return null;
  let minor = 0;
  try { minor = parseCurrencyMinor(amountText, currency); } catch { return null; }
  if (minor <= 0) return null;
  const conv = convertAmountToReporting(minor, currency, summary.currency, summary.today);
  if (conv.unavailable) return null;
  const after = checkPurchase(summary, conv.amount);
  const text = after.freeAfter > 0
    ? fill(uiText("After this: {amount} a day until payday"), {
        amount: `${conv.estimated ? "≈ " : ""}${money(after.dailyAfter, summary.currency)}`,
      })
    : fill(uiText("After this: {amount} short before payday"), { amount: money(-after.freeAfter, summary.currency) });
  return <p className="muted small payday-hint" role="status">{text}</p>;
}
