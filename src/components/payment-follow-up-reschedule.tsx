"use client";

import { useId, useRef } from "react";
import { CalendarClock } from "lucide-react";
import { updateChargeDueDate } from "@/app/actions/core";
import { SubmitButton } from "@/components/submit-button";

export function PaymentFollowUpReschedule({ memberId, memberName, chargeId, dueOn, today }: {
  memberId: string;
  memberName: string;
  chargeId: string;
  dueOn: string;
  today: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const dateId = useId();
  const defaultDate = dueOn < today ? today : dueOn;

  return <form action={updateChargeDueDate} onSubmit={() => dialog.current?.close()}>
    <input type="hidden" name="member_id" value={memberId}/>
    <input type="hidden" name="charge_id" value={chargeId}/>
    <input type="hidden" name="return_path" value="/reminders?filter=payments"/>
    <SubmitButton type="button" className="follow-up-reschedule" aria-haspopup="dialog" pendingLabel="Saving…" onClick={() => {
      if (dateInput.current) dateInput.current.value = defaultDate;
      dialog.current?.showModal();
      dateInput.current?.focus();
    }}>
      <CalendarClock size={14} aria-hidden="true"/> Reschedule
    </SubmitButton>
    <dialog ref={dialog} className="confirm-action-dialog" aria-labelledby={titleId}>
      <h2 id={titleId}>Reschedule payment follow-up</h2>
      <p>{memberName}</p>
      <div className="field">
        <label htmlFor={dateId}>Next follow-up date</label>
        <input ref={dateInput} id={dateId} type="date" name="due_on" min={today} defaultValue={defaultDate} required/>
      </div>
      <div className="confirm-action-buttons">
        <button type="button" className="button secondary" onClick={() => dialog.current?.close()}>Cancel</button>
        <SubmitButton className="button" pendingLabel="Saving…">Save date</SubmitButton>
      </div>
    </dialog>
  </form>;
}
