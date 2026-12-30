import { useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Alert, Button, IconButton, TextField } from "@silsilalabs/ui";
import { formatCurrencyInput, parseCurrencyMinor } from "./currency";
import type { ImportTransaction } from "./csv";
import { formatDate } from "./dates";
import {
  accountCurrency,
  balance,
  errorMessage,
  isIsoCalendarDate,
  money,
  today,
  type Account,
  type Transaction,
} from "./domain";
import { translateText as uiText } from "./i18n";
import { balanceAdjustment, checkBalance, earliestAdjustmentDate } from "./reconcile";
import { isBackdropClick } from "./ui/backdropClick";

/**
 * "My bank says X": compares what the bank shows at the end of a day with the
 * account's balance for that day, and can add one adjustment for the gap.
 */
export function ReconcileBalanceDialog({
  account,
  transactions,
  onClose,
  onSave,
  onViewTransactions,
}: {
  account: Account;
  transactions: readonly Transaction[];
  onClose: () => void;
  onSave: (adjustment: ImportTransaction) => Promise<void>;
  onViewTransactions?: (accountId: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const currency = accountCurrency(account);
  const [text, setText] = useState("");
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const parsed = useMemo((): { value: number } | { error: string } | null => {
    if (!text.trim()) return null;
    try {
      return { value: parseCurrencyMinor(text, currency) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [text, currency]);
  const validDate = isIsoCalendarDate(date);
  const check =
    parsed && "value" in parsed && validDate
      ? checkBalance(account, transactions, parsed.value, date)
      : null;
  const earliest = earliestAdjustmentDate(account);
  const blocked = !!check && check.difference !== 0 && check.beforeAnchor;
  const signed = (v: number) => `${v > 0 ? "+" : ""}${money(v, currency)}`;
  const shownNow = balance(account, transactions as Transaction[]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!check) return;
    if (!check.difference) {
      onClose();
      return;
    }
    const adjustment = balanceAdjustment(
      account,
      check,
      `${uiText("Matched to the bank balance of")} ${money(check.bankBalance, currency)}`,
    );
    if (!adjustment) return;
    setBusy(true);
    setError("");
    try {
      await onSave(adjustment);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal record-editor-modal"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (!busy && isBackdropClick(e)) onClose();
      }}
      aria-labelledby="reconcile-title"
    >
      <div className="modal-head">
        <div>
          <span className="eyebrow">{uiText("CHECK AGAINST YOUR BANK")}</span>
          <h2 id="reconcile-title">
            {uiText("Match balance")} · {account.name}
          </h2>
        </div>
        <IconButton
          icon={X}
          variant="ghost"
          size="sm"
          disabled={busy}
          label={uiText("Close dialog")}
          onClick={onClose}
        />
      </div>
      <form onSubmit={submit}>
        <p className="form-hint">
          {uiText("Enter what your bank shows for this account at the end of a day. If it differs, you can add one balance adjustment on that day so the two match.")}{" "}
          {uiText("Use a negative balance for credit card debt or an overdraft.")}
        </p>
        <div className="form-row">
          <TextField
            label={<>{uiText("Balance your bank shows")} ({currency})</>}
            inputMode="decimal"
            autoFocus
            value={text}
            disabled={busy}
            placeholder={formatCurrencyInput(shownNow, currency)}
            onChange={(e) => setText(e.target.value)}
          />
          <TextField
            label={uiText("At the end of")}
            type="date"
            value={date}
            min={earliest ?? undefined}
            max={today()}
            disabled={busy}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        {parsed && "error" in parsed && <Alert tone="danger">{parsed.error}</Alert>}
        {!check && !(parsed && "error" in parsed) && (
          <p className="form-hint">
            {uiText("{app} shows")} <b>{money(shownNow, currency)}</b>{" "}
            {uiText("for this account now.")}
          </p>
        )}
        {check && check.difference === 0 && (
          <Alert tone="success" title={uiText("Balances match")}>
            {uiText("Your bank and {app} both show")}{" "}
            {money(check.bankBalance, currency)} {uiText("at the end of")}{" "}
            {formatDate(check.date)}.
          </Alert>
        )}
        {blocked && earliest && (
          <Alert tone="danger" title={`${uiText("Off by")} ${signed(check.difference)}`}>
            {uiText("That day is before the balance you set for this account, so an adjustment there can't change it. Pick")}{" "}
            {formatDate(earliest)} {uiText("or later, or edit the account's balance instead.")}
          </Alert>
        )}
        {check && check.difference !== 0 && !blocked && (
          <Alert
            tone="warning"
            title={`${uiText("Off by")} ${signed(check.difference)}`}
          >
            {uiText("{app} shows")} <b>{money(check.appBalance, currency)}</b>{" "}
            {uiText("at the end of")} {formatDate(check.date)}.{" "}
            {check.difference > 0
              ? uiText("Your bank has more, so money coming in may be missing, or spending was added twice.")
              : uiText("Your bank has less, so spending may be missing, or money coming in was added twice.")}{" "}
            {uiText("Adding an adjustment records the difference as one uncategorized transaction named “Balance adjustment”.")}
          </Alert>
        )}
        {onViewTransactions && check && check.difference !== 0 && !blocked && (
          <p className="form-hint">
            <Button
              type="button"
              variant="text"
              size="sm"
              disabled={busy}
              onClick={() => {
                onClose();
                onViewTransactions(account.id);
              }}
            >
              {uiText("Look at transactions first")}
            </Button>
          </p>
        )}
        {error && (
          <Alert tone="danger" className="error">
            {error}
          </Alert>
        )}
        <div className="modal-actions">
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            {uiText("Cancel")}
          </Button>
          <Button
            type="submit"
            variant="primary"
            trailingIcon={Check}
            loading={busy}
            disabled={busy || !check || blocked}
          >
            {check && check.difference !== 0
              ? `${uiText("Add adjustment of")} ${signed(check.difference)}`
              : uiText("Done")}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
