"use client";

import { useId, useRef, type ReactNode } from "react";
import { SubmitButton } from "@/components/submit-button";

export function ConfirmActionForm({
  action,
  memberId,
  message,
  className,
  disabled,
  label,
  icon,
  pendingLabel = "Working…",
}: {
  action: (formData: FormData) => Promise<void>;
  memberId: string;
  message: string;
  className?: string;
  disabled?: boolean;
  label: string;
  icon?: ReactNode;
  pendingLabel?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  return <form action={action}>
    <input type="hidden" name="member_id" value={memberId}/>
    <SubmitButton type="button" className={className} disabled={disabled} title={icon ? label : undefined} aria-label={icon ? label : undefined} aria-haspopup="dialog" pendingLabel={icon ? "…" : pendingLabel} onClick={() => {
      dialogRef.current?.showModal();
      cancelRef.current?.focus();
    }}>{icon ?? label}</SubmitButton>
    <dialog ref={dialogRef} className="confirm-action-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}>
      <h2 id={titleId}>{label}?</h2>
      <p id={descriptionId}>{message}</p>
      <div className="confirm-action-buttons">
        <button ref={cancelRef} type="button" className="button secondary" onClick={() => dialogRef.current?.close()}>Cancel</button>
        <SubmitButton className="button danger" disabled={disabled} pendingLabel={pendingLabel}>Regenerate QR</SubmitButton>
      </div>
    </dialog>
  </form>;
}
