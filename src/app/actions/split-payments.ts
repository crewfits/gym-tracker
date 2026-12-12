"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { newMemberSchema } from "@/lib/new-member-validation";
import { canAccess } from "@/lib/permissions";
import { parsePaymentRows, type SplitPaymentResult } from "@/lib/split-payments";
import { decodePhotoDataUrl, saveMemberPhoto } from "@/lib/member-photo-upload";

const money = z.string().regex(/^\d+(\.\d{1,2})?$/, "Enter an amount with up to 2 decimal places.").transform(v => Math.round(Number(v) * 100)).refine(Number.isSafeInteger);
const handlerSchema = z.uuid().or(z.literal("")).optional();
const membershipSchema = z.object({
  member_id: z.uuid(), plan_id: z.uuid(), starts_on: z.iso.date(), expires_on: z.iso.date(),
  due_on: z.iso.date(),
  subtotal: money, discount: money, gst_rate: z.coerce.number().min(0).max(100), handled_by_gym_user_id: handlerSchema,
}).refine(v => v.discount <= v.subtotal, { path: ["discount"], message: "Discount cannot exceed the plan price." })
  .refine(v => v.due_on >= v.starts_on, { path: ["due_on"], message: "Payment follow-up date cannot be before the membership start date." });

async function submit(kind: "activate" | "enroll" | "renew" | "collect", form: FormData): Promise<SplitPaymentResult> {
  let completedMember: string | undefined;
  let memberEmailStatus: "success" | "failure" | undefined;
  try {
    const requestId = z.uuid().parse(form.get("request_id"));
    let payments;
    try { payments = parsePaymentRows(JSON.parse(String(form.get("payments") ?? "[]"))); }
    catch { return { ok: false, fieldErrors: { payments: "Check the amount, method and date in each payment entry." } }; }
    if (kind === "collect" && !payments.length) return { ok: false, fieldErrors: { payments: "Add at least one payment." } };
    const values = Object.fromEntries(form);
    let details: Record<string, unknown>;
    const handledBy = typeof values.handled_by_gym_user_id === "string" && values.handled_by_gym_user_id ? values.handled_by_gym_user_id : null;
    if (kind === "activate") {
      const input = newMemberSchema.parse({ ...values, amount_paid: (payments.reduce((sum, p) => sum + p.amount_paise, 0) / 100).toFixed(2), method: "cash", paid_on: values.starts_on, reference: "" });
      details = { name: input.name, phone: input.phone, email: input.email, old_member_id: input.old_member_id, notes: input.notes, plan_id: input.plan_id, starts_on: input.starts_on, expires_on: input.expires_on, due_on: input.due_on, subtotal_paise: input.subtotal, discount_paise: input.discount, gst_rate_basis_points: Math.round(input.gst_rate * 100), shared_phone: input.shared_phone === "on", generate_qr: input.generate_qr === "on", ...(form.has("handled_by_gym_user_id") ? { handled_by_gym_user_id: handledBy } : {}) };
      try { decodePhotoDataUrl(String(form.get("profile_photo_data_url") ?? "")); }
      catch (error) { return { ok: false, fieldErrors: { profile_photo_data_url: error instanceof Error ? error.message : "Choose a valid photo." } }; }
    } else if (kind === "collect") {
      details = { ...z.object({ member_id: z.uuid(), charge_id: z.uuid(), notes: z.string().max(2000), handled_by_gym_user_id: handlerSchema }).parse(values), handled_by_gym_user_id: handledBy };
    } else {
      const input = membershipSchema.parse({ ...values, starts_on: kind === "renew" ? values.renewal_date : values.starts_on, discount: values.discount || "0", gst_rate: values.gst_rate || "0" });
      details = { member_id: input.member_id, plan_id: input.plan_id, starts_on: input.starts_on, expires_on: input.expires_on, due_on: input.due_on, subtotal_paise: input.subtotal, discount_paise: input.discount, gst_rate_basis_points: Math.round(input.gst_rate * 100), ...(form.has("handled_by_gym_user_id") ? { handled_by_gym_user_id: handledBy } : {}) };
    }
    const permission = kind === "activate" ? "members.create" : kind === "collect" ? "payments.manage" : "payments.manage";
    const { supabase, gym, viewer, user } = await requirePermission(permission);
    const { data, error } = await supabase.rpc("submit_payment_operation", { p_request_id: requestId, p_kind: kind, p_details: details, p_payments: payments });
    if (error) {
      const field = ["plan_id", "phone", "shared_phone", "expires_on", "due_on", "payments", "handled_by_gym_user_id"].includes(error.hint) ? error.hint : undefined;
      return { ok: false, fieldErrors: field ? { [field]: error.message } : {}, error: field ? undefined : error.message, ...(field === "phone" && z.uuid().safeParse(error.details).success ? { reactivateUrl: `/members/${error.details}?reactivate=1` } : {}) };
    }
    const result = z.object({ member_id: z.uuid(), operation_id: z.uuid(), payment_ids: z.array(z.uuid()) }).parse(data);
    completedMember = result.member_id;
    const completionNotices = ["Saved successfully."];
    if (kind === "activate" && form.get("profile_photo_data_url")) {
      try {
        const path = await saveMemberPhoto(supabase, gym.id, result.member_id, String(form.get("profile_photo_data_url")));
        const { error: photoError } = await supabase.from("members").update({ profile_photo_path: path }).eq("id", result.member_id).eq("gym_id", gym.id);
        if (photoError) throw photoError;
      } catch { completionNotices.push("The member was created, but photo upload failed. Add the photo from the member profile."); }
    }
    if ((kind === "activate" || kind === "renew") && typeof (supabase as { from?: unknown }).from === "function") {
      try {
        const [{ requestAppOrigin }, memberEmail] = await Promise.all([
          import("@/lib/app-origin"),
          import("@/lib/member-email"),
        ]);
        const origin = await requestAppOrigin();
        if (kind === "activate") {
          await memberEmail.sendActivationEmail(supabase, gym, result.member_id, result.payment_ids[0] ?? null, { origin, createdBy: user?.id });
          memberEmailStatus = "success";
          completionNotices.push("Activation email sent.");
        } else {
          await memberEmail.sendQrPassEmail(supabase, gym, result.member_id, { origin, createdBy: user?.id, paymentId: result.payment_ids[0] ?? null });
          memberEmailStatus = "success";
          completionNotices.push("Renewal email sent.");
        }
      } catch (emailError) {
        memberEmailStatus = "failure";
        completionNotices.push(`${kind === "renew" ? "Renewal" : "Activation"} email was not sent: ${emailError instanceof Error ? emailError.message : "try manual resend from QR/receipt page."}`);
      }
    }
    revalidatePath("/", "layout");
    const generatedQr = kind === "activate" && details.generate_qr === true;
    const canReviewPayments = canAccess(viewer, "payments.view");
    const path = generatedQr ? `/members/${result.member_id}/qr` : result.payment_ids.length && canReviewPayments ? `/payments/${result.operation_id}` : `/members/${result.member_id}`;
    return { ok: true, location: `${path}?success=${encodeURIComponent(completionNotices.join(" "))}`, analytics: { operation: kind, ...(memberEmailStatus ? { emailStatus: memberEmailStatus } : {}) } };
  } catch (error) {
    if (completedMember) return { ok: true, location: `/members/${completedMember}?error=${encodeURIComponent("Saved successfully. Open membership history to review payments.")}` };
    if (error instanceof z.ZodError) return { ok: false, fieldErrors: Object.fromEntries(error.issues.map(issue => [String(issue.path[0]), issue.message])) };
    return { ok: false, fieldErrors: {}, error: "Could not confirm saving. Your entries are preserved. Retry with the same details to avoid duplicates." };
  }
}
export async function activateWithPayments(form: FormData) { return submit("activate", form); }
export async function enrollWithPayments(form: FormData) { return submit("enroll", form); }
export async function renewWithPayments(form: FormData) { return submit("renew", form); }
export async function collectPayments(form: FormData) { return submit("collect", form); }
