import { useEffect, useMemo, useState } from "react";
import { Alert, Checkbox, TextField } from "@silsilalabs/ui";
import { formatCurrencyInput, parseCurrencyMinor } from "./currency";
import type { ImportTransaction } from "./csv";
import { formatDate } from "./dates";
import {
  accountCurrency,
  isIsoCalendarDate,
  money,
  type Ledger,
  type Transaction,
} from "./domain";
import { translateText as uiText } from "./i18n";
import {
  balanceAdjustment,
  checkBalance,
  transactionsAfterImport,
  type StatementClosing,
} from "./reconcile";

/**
 * Compares a statement's closing balance with what the account will show once
 * the import is saved. The closing balance is read from the file when it has
 * one, and can always be typed. A difference can be fixed by adding a
 * balance adjustment to the same import (so undoing the import removes it).
 */
export function StatementBalanceCheck({
  ledger,
  accountId,
  creates,
  paired,
  detected,
  latestDate,
  disabled,
  onAdjustmentChange,
}: {
  ledger: Ledger;
  accountId: string;
  /** Rows that will be added. */
  creates: readonly ImportTransaction[];
  /** Existing transactions the import changes. */
  paired: readonly Transaction[];
  /** The closing balance found in the file, if any. */
  detected: StatementClosing | null;
  /** The newest date in the file, used when the file has no balance. */
  latestDate: string;
  disabled?: boolean;
  onAdjustmentChange: (adjustment: ImportTransaction | null) => void;
}) {
  const account = ledger.accounts.find((a) => a.id === accountId);
  const currency = accountCurrency(account);
  const [text, setText] = useState("");
  const [date, setDate] = useState("");
  const [add, setAdd] = useState(false);

  // A new file or account starts again from what that file says.
  const detectedKey = `${accountId}|${detected?.balance ?? ""}|${detected?.date ?? ""}|${latestDate}`;
  useEffect(() => {
    setText(detected ? formatCurrencyInput(detected.balance, currency) : "");
    setDate(detected?.date ?? latestDate);
    setAdd(false);
  }, [detectedKey]);

  const result = useMemo(() => {
    if (!account || !text.trim() || !isIsoCalendarDate(date)) return null;
    let bank: number;
    try {
      bank = parseCurrencyMinor(text, currency);
    } catch (e) {
      return { error: (e as Error).message } as const;
    }
    const after = transactionsAfterImport(ledger.transactions, creates, paired);
    return { check: checkBalance(account, after, bank, date) } as const;
  }, [account, text, date, currency, ledger.transactions, creates, paired]);

  const check = result && "check" in result ? result.check : null;
  const adjustment = useMemo(
    () =>
      account && check && add
        ? balanceAdjustment(
            account,
            check,
            uiText("Added on import to match the statement balance"),
          )
        : null,
    [account, check, add],
  );
  // Callers rebuild their rows on every render, so only report a real change.
  const adjustmentKey = adjustment ? JSON.stringify(adjustment) : "";
  useEffect(() => {
    onAdjustmentChange(adjustment);
  }, [adjustmentKey]);

  if (!account) return null;
  const signed = (v: number) => `${v > 0 ? "+" : ""}${money(v, currency)}`;
  return (
    <section className="statement-check" aria-labelledby="statement-check-title">
      <h3 id="statement-check-title">{uiText("Check against your statement")}</h3>
      <p className="form-hint">
        {detected
          ? uiText("The closing balance below was read from the file. Change it if your statement shows something else.")
          : uiText("Type the closing balance from your statement to check that nothing is missing or counted twice.")}{" "}
        {uiText("Use a negative balance for credit card debt or an overdraft.")}
      </p>
      <div className="form-row">
        <TextField
          label={<>{uiText("Statement closing balance")} ({currency})</>}
          optional
          inputMode="decimal"
          value={text}
          disabled={disabled}
          placeholder={formatCurrencyInput(0, currency)}
          onChange={(e) => setText(e.target.value)}
        />
        <TextField
          label={uiText("At the end of")}
          type="date"
          value={date}
          disabled={disabled}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
      {result && "error" in result && <Alert tone="danger">{result.error}</Alert>}
      {check && check.difference === 0 && (
        <Alert tone="success">
          {uiText("After this import, the balance matches your statement:")}{" "}
          {money(check.bankBalance, currency)}.
        </Alert>
      )}
      {check && check.difference !== 0 && check.beforeAnchor && (
        <Alert tone="warning" title={`${uiText("Off by")} ${signed(check.difference)}`}>
          {uiText("That day is before the balance you set for this account, so an adjustment there can't change it. Pick")}{" "}
          {formatDate(account.opening_date)} {uiText("or later, or edit the account's balance instead.")}
        </Alert>
      )}
      {check && check.difference !== 0 && !check.beforeAnchor && (
        <Alert tone="warning" title={`${uiText("Off by")} ${signed(check.difference)}`}>
          <p className="statement-check-detail">
            {uiText("After this import the account will show")}{" "}
            <b>{money(check.appBalance, currency)}</b>{" "}
            {uiText("at the end of")} {formatDate(check.date)},{" "}
            {uiText("but your statement says")} <b>{money(check.bankBalance, currency)}</b>.{" "}
            {uiText("Look for rows left out, duplicates kept, or transactions already added by hand.")}
          </p>
          <Checkbox
            isSelected={add}
            isDisabled={disabled}
            onChange={setAdd}
            label={`${uiText("Also add a balance adjustment of")} ${signed(check.difference)}`}
          />
        </Alert>
      )}
    </section>
  );
}
