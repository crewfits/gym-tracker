"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { CalendarDays, ChevronDown, Info } from "lucide-react";
import { updateChargeDueDateInline } from "@/app/actions/core";
import { formatDisplayDate } from "@/lib/domain";

export function FollowUpDatePopover({ memberId, chargeId, dueOn }: {
  memberId: string;
  chargeId: string;
  dueOn: string;
}) {
  const panelId = useId();
  const panel = useRef<HTMLFormElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open || pending) return;
    function dismissOutside(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !panel.current?.contains(target) && !trigger.current?.contains(target)) {
        setOpen(false);
        setError("");
      }
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [open, pending]);

  function close() {
    setOpen(false);
    setError("");
    trigger.current?.focus();
  }

  function save(formData: FormData) {
    startTransition(async () => {
      setError("");
      try {
        const result = await updateChargeDueDateInline(formData);
        if (result.ok) {
          close();
        } else {
          setError(result.error);
        }
      } catch {
        setError("Could not update the follow-up date. Try again.");
      }
    });
  }

  return <div className="member-overview-follow-up-controls" onKeyDown={(event) => {
    if (event.key === "Escape" && open && !pending) {
      event.preventDefault();
      close();
    }
  }}>
    <div className="member-overview-follow-up-editor">
    <button ref={trigger} type="button" className="member-overview-tag member-overview-follow-up" aria-label={dueOn ? `Edit payment deadline, ${formatDisplayDate(dueOn)}` : "Set payment deadline"} aria-expanded={open} aria-controls={open ? panelId : undefined} aria-disabled={pending} onClick={() => {
      if (pending) return;
      if (open) close();
      else setOpen(true);
    }}>
      <CalendarDays size={13} aria-hidden="true"/>
      {dueOn ? <span>Pay by <time dateTime={dueOn}>{formatDisplayDate(dueOn)}</time></span> : "Set payment deadline"}
      <ChevronDown size={14} aria-hidden="true"/>
    </button>
    {open && <form ref={panel} id={panelId} className="member-follow-up-popover" onSubmit={(event) => {
      event.preventDefault();
      if (!pending) save(new FormData(event.currentTarget));
    }}>
      <input type="hidden" name="member_id" value={memberId}/>
      <input type="hidden" name="charge_id" value={chargeId}/>
      <label className="field">Payment deadline <input type="date" name="due_on" defaultValue={dueOn} required autoFocus disabled={pending}/></label>
      {error && <small className="field-error" role="alert">{error}</small>}
      <div className="member-follow-up-popover-actions">
        <button className="button secondary small" type="button" onClick={close} disabled={pending}>Cancel</button>
        <button className="button small" type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </div>
    </form>}
    </div>
    <div className="member-overview-follow-up-info">
      <button type="button" className="member-overview-follow-up-info-button" aria-label="About the payment deadline" aria-describedby={`${panelId}-info`}><Info size={16} aria-hidden="true"/></button>
      <div id={`${panelId}-info`} className="member-overview-follow-up-info-popover" role="tooltip">Balance is due by this date. QR access stays active through the deadline. The owner can edit the date if the member needs more time.</div>
    </div>
  </div>;
}
