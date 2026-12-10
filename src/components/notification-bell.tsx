"use client";

import { Bell, ListX, Mail, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export type NotificationBellEvent = {
  id: string;
  kind: string;
  status: string;
  to_email: string;
  created_at: string;
  display_time: string;
  members: { name: string; member_code: string } | { name: string; member_code: string }[] | null;
};

const dismissalChange = "reminder-dismissals-change";

function subscribeToDismissals(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(dismissalChange, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(dismissalChange, callback);
  };
}

export function NotificationBell({ events, scope }: { events: NotificationBellEvent[]; scope: string }) {
  const [open, setOpen] = useState(false);
  const [sessionDismissals, setSessionDismissals] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const storageKey = `fitkiro:reminder-dismissals:${scope}`;
  const saved = useSyncExternalStore(subscribeToDismissals, () => {
    try { return window.localStorage.getItem(storageKey) ?? ""; }
    catch { return ""; }
  }, () => "");
  const dismissed = new Set([...saved.split(","), ...sessionDismissals]);
  const visible = events.filter((event) => !dismissed.has(event.id));

  function dismiss(ids: string[]) {
    const next = [...new Set([...dismissed, ...ids])].filter(Boolean);
    try {
      window.localStorage.setItem(storageKey, next.join(","));
      window.dispatchEvent(new Event(dismissalChange));
    } catch {
      setSessionDismissals(next);
    }
  }

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return <div className="notification-bell" ref={ref}>
    <button type="button" aria-label="Recent reminder notifications" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <Bell size={17}/>{visible.length > 0 && <span>{visible.length}</span>}
    </button>
    {open && <div className="notification-popover">
      <header>
        <strong>Recent reminders</strong>
        {visible.length > 0 && <button className="notification-dismiss" type="button" title="Clear all" aria-label="Clear all reminders" onClick={() => dismiss(visible.map((event) => event.id))}><ListX size={17} aria-hidden="true"/></button>}
      </header>
      <div>{visible.map((event) => {
        const member = Array.isArray(event.members) ? event.members[0] : event.members;
        const recipient = member?.name ?? event.to_email;
        return <div className={`notification-item ${event.status}`} key={event.id}>
          <span><Mail size={14}/></span>
          <p><b>{recipient}</b><small>{emailKindLabel(event.kind)} · {event.display_time}</small></p>
          <em>{event.status === "sent" ? "Sent" : "Failed"}</em>
          <button className="notification-dismiss" type="button" title="Dismiss reminder" aria-label={`Dismiss reminder for ${recipient}`} onClick={() => dismiss([event.id])}><X size={15} aria-hidden="true"/></button>
        </div>;
      })}{!visible.length && <small className="muted">{events.length ? "No recent reminders to show." : "No email reminders sent yet."}</small>}</div>
    </div>}
  </div>;
}

function emailKindLabel(kind: string) {
  return kind === "membership_expired" ? "Expired membership" : "Expiring membership";
}
