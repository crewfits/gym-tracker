"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Archive, Ellipsis, Pencil, RefreshCw, Share2 } from "lucide-react";

export function MemberRowMenu({ memberId, memberName, archived, canRenew }: {
  memberId: string;
  memberName: string;
  archived: boolean;
  canRenew: boolean;
}) {
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const profileHref = `/members/${memberId}`;

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !panel.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !trigger.current || !panel.current) return;
    const button = trigger.current.getBoundingClientRect();
    const width = panel.current.offsetWidth;
    const height = panel.current.offsetHeight;
    const left = Math.max(8, Math.min(button.right - width, window.innerWidth - width - 8));
    const fitsBelow = button.bottom + height + 16 <= window.innerHeight;
    panel.current.style.left = `${left}px`;
    panel.current.style.top = `${Math.max(8, fitsBelow ? button.bottom + 8 : button.top - height - 8)}px`;
  }, [open]);

  return <>
    <button ref={trigger} type="button" className="button secondary small member-row-menu-trigger"
      aria-label={`More actions for ${memberName}`} aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((value) => !value)}>
      <Ellipsis size={17} aria-hidden="true"/>
    </button>
    {open && typeof document !== "undefined" && createPortal(<div ref={panel} id={menuId} className="member-row-menu" role="menu">
      {canRenew && <Link href={`${profileHref}/renew`}><RefreshCw size={16} aria-hidden="true"/> Renew membership</Link>}
      {!archived && <Link href={`${profileHref}/qr`}><Share2 size={16} aria-hidden="true"/> Share QR pass</Link>}
      <Link href={`${profileHref}#member-details`}><Pencil size={16} aria-hidden="true"/> Edit member</Link>
      {!archived && <Link className="member-row-menu-archive" href={`${profileHref}#member-archive`}><Archive size={16} aria-hidden="true"/> Archive member</Link>}
    </div>, document.body)}
  </>;
}
