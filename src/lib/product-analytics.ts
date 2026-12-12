"use client";

export type ProductAnalyticsEvent =
  | { name: "membership_renewed" }
  | { name: "balance_collected" }
  | { name: "member_email_action_completed"; emailType: "activation" | "renewal"; status: "success" | "failure" }
  | { name: "email_send_requested"; emailType: "reminder" | "reminder_batch" | "receipt" | "qr_pass" };

export function trackProductEvent(event: ProductAnalyticsEvent) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("fitkiro:analytics", { detail: event }));
}
