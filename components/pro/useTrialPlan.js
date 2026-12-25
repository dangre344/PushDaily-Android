import { useEffect, useState } from "react";

import { getPlans, isProActive, onProChange, purchasesAvailable } from "../../constants/pro";
import { PRO_SALES_OPEN } from "../../constants/proWaitlist";

/**
 * The plan with a free trial, when the store offers one to THIS account; else
 * null. Trial wording must only ever come from here: Google Play gives a
 * trial once per person, so promising it to everyone would be untrue.
 * `on` = false skips the lookup (e.g. a closed sheet).
 */
export function useTrialPlan(on = true) {
  const [plan, setPlan] = useState(null);
  useEffect(() => {
    if (!on || !PRO_SALES_OPEN || !purchasesAvailable() || isProActive()) return;
    let alive = true;
    getPlans()
      .then((all) => alive && setPlan(all.find((p) => p.trialDays > 0) || null))
      .catch(() => {});
    const off = onProChange((s) => s.active && setPlan(null));
    return () => {
      alive = false;
      off();
    };
  }, [on]);
  return plan;
}
