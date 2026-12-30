import type { BudgetPace } from "./budgets.ts";
import { translateText as uiText } from "./i18n.ts";

/** "Where spending would be today", for the marker on a budget bar. */
export const paceMarkLabel = () => uiText("Where spending would be today at an even pace");

/** "AED 120 over pace", "AED 80 under pace" or "On pace". */
export function paceStateText(pace: BudgetPace, money: (v: number) => string): string {
  if (pace.state === "fast")
    return uiText("{amount} over pace").replace("{amount}", money(pace.delta));
  if (pace.state === "slow")
    return uiText("{amount} under pace").replace("{amount}", money(-pace.delta));
  return uiText("On pace");
}

/** "AED 40 a day until the month ends", or "" once nothing is left. */
export function paceDailyText(pace: BudgetPace, money: (v: number) => string): string {
  if (pace.perDay <= 0) return "";
  const template =
    pace.daysLeft === 1 ? "{amount} left for today" : "{amount} a day until the month ends";
  return uiText(template).replace("{amount}", money(pace.perDay));
}

/** Both parts on one line, "On pace · AED 40 a day until the month ends". */
export function paceLine(pace: BudgetPace, money: (v: number) => string): string {
  return [paceStateText(pace, money), paceDailyText(pace, money)].filter(Boolean).join(" · ");
}
