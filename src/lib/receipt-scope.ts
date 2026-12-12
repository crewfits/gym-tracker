import type { SupabaseClient } from "@supabase/supabase-js";

export type CustomerReceiptPayment = {
  id: string;
  amount_paise: number;
  method: string;
  reference: string | null;
  voided_at: string | null;
  payment_reversals: { amount_paise: number }[];
};

export type CustomerReceiptLine = {
  id: string;
  amountPaise: number;
  method: string | null;
  reference: string | null;
};

export type ReceiptBalancePayment = {
  amount_paise: number;
  voided_at: string | null;
  payment_reversals: { amount_paise: number }[];
};

export function netPayment(payment: ReceiptBalancePayment) {
  const reversedPaise = payment.payment_reversals.reduce((sum, reversal) => sum + Number(reversal.amount_paise), 0);
  return payment.voided_at ? 0 : Math.max(0, Number(payment.amount_paise) - reversedPaise);
}

export function outstandingReceiptBalance(totalPaise: number, payments: ReceiptBalancePayment[]) {
  return Math.max(0, Number(totalPaise) - payments.reduce((sum, payment) => sum + netPayment(payment), 0));
}

export function previousReceiptPayments<T extends { id: string; created_at?: string }>(allPayments: T[], currentPayments: T[]) {
  const currentIds = new Set(currentPayments.map(payment => payment.id));
  const currentDates = currentPayments.map(payment => payment.created_at).filter((value): value is string => Boolean(value));
  const cutoff = currentDates.length ? currentDates.sort()[0] : null;
  return allPayments.filter(payment => !currentIds.has(payment.id) && (!cutoff || !payment.created_at || payment.created_at < cutoff));
}

export function groupPaymentsByReceipt<T extends { id: string; operation_id: string | null; created_at: string }>(payments: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const payment of [...payments].sort((left, right) => left.created_at.localeCompare(right.created_at))) {
    const key = payment.operation_id ?? payment.id;
    const group = groups.get(key);
    if (group) group.push(payment);
    else groups.set(key, [payment]);
  }
  return [...groups.values()];
}

export function customerReceiptSummary(payments: CustomerReceiptPayment[], consolidatedCorrection: boolean) {
  const active = payments
    .map((payment) => ({ payment, amountPaise: netPayment(payment) }))
    .filter((item) => item.amountPaise > 0);
  const totalReceivedPaise = active.reduce((sum, item) => sum + item.amountPaise, 0);

  if (consolidatedCorrection) {
    const methods = new Set(active.map((item) => item.payment.method));
    return {
      totalReceivedPaise,
      lines: totalReceivedPaise > 0 ? [{
        id: "corrected-final-payment",
        amountPaise: totalReceivedPaise,
        method: methods.size === 1 ? active[0].payment.method : null,
        reference: null,
      }] satisfies CustomerReceiptLine[] : [],
    };
  }

  return {
    totalReceivedPaise,
    lines: active.map(({ payment, amountPaise }) => ({
      id: payment.id,
      amountPaise,
      method: payment.method,
      reference: payment.reference,
    })) satisfies CustomerReceiptLine[],
  };
}

export async function isConsolidatedCorrectionReceipt(supabase: SupabaseClient, operationId: string | null, gymId?: string) {
  if (!operationId) return false;
  let query = supabase.from("payment_operations").select("payload").eq("id", operationId);
  if (gymId) query = query.eq("gym_id", gymId);
  const { data, error } = await query.maybeSingle<{ payload: { kind?: string } | null }>();
  if (error) throw error;
  return data?.payload?.kind === "membership_correction";
}
