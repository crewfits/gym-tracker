"use client";

import { useId, useRef } from "react";
import Link from "next/link";
import { Archive, Ellipsis, Pencil, Share2 } from "lucide-react";

export function MemberRowMenu({ memberId, memberName, archived }: {
  memberId: string;
  memberName: string;
  archived: boolean;
}) {
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const profileHref = `/members/${memberId}`;

  return <>
    <button ref={trigger} type="button" className="button secondary small member-row-menu-trigger"
      popoverTarget={menuId} aria-label={`More actions for ${memberName}`}>
      <Ellipsis size={17} aria-hidden="true"/>
    </button>
    <div id={menuId} popover="auto" className="member-row-menu" onToggle={(event) => {
      if (event.newState !== "open" || !trigger.current) return;
      const panel = event.currentTarget;
      const button = trigger.current.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      const left = Math.max(8, Math.min(button.right - width, window.innerWidth - width - 8));
      const fitsBelow = button.bottom + height + 16 <= window.innerHeight;
      panel.style.left = `${left}px`;
      panel.style.top = `${Math.max(8, fitsBelow ? button.bottom + 8 : button.top - height - 8)}px`;
    }}>
      {!archived && <Link href={`${profileHref}/qr`}><Share2 size={16} aria-hidden="true"/> Share QR pass</Link>}
      <Link href={`${profileHref}#member-details`}><Pencil size={16} aria-hidden="true"/> Edit member</Link>
      {!archived && <Link className="member-row-menu-archive" href={`${profileHref}#member-archive`}><Archive size={16} aria-hidden="true"/> Archive member</Link>}
    </div>
  </>;
}
