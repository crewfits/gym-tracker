try {
  for (const element of document.querySelectorAll("[data-sharkid], [data-sharklabel]")) {
    element.removeAttribute("data-sharkid");
    element.removeAttribute("data-sharklabel");
  }
} catch {}

const projectKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
let activePath = window.location.pathname;
let capture: ((pathname: string) => void) | undefined;
let captureEvent: ((name: string, properties?: Record<string, string>) => void) | undefined;

window.addEventListener("fitkiro:analytics", (event) => {
  const detail = (event as CustomEvent<unknown>).detail;
  if (!detail || typeof detail !== "object" || !("name" in detail)) return;
  const payload = detail as Record<string, unknown>;

  if (payload.name === "membership_renewed" || payload.name === "balance_collected") {
    captureEvent?.(payload.name);
  } else if (payload.name === "member_email_action_completed" && (payload.emailType === "activation" || payload.emailType === "renewal") && (payload.status === "success" || payload.status === "failure")) {
    captureEvent?.(payload.name, { email_type: payload.emailType, status: payload.status });
  } else if (payload.name === "email_send_requested" && ["reminder", "reminder_batch", "receipt", "qr_pass"].includes(String(payload.emailType))) {
    captureEvent?.(payload.name, { email_type: String(payload.emailType) });
  }
});

document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  const emailType = form.dataset.analyticsEmailType;
  if (["reminder", "reminder_batch", "receipt", "qr_pass"].includes(emailType ?? "")) {
    captureEvent?.("email_send_requested", { email_type: emailType! });
  }
}, true);

function analyticsRoute(pathname: string): string | null {
  if (pathname === "/" || pathname === "/login") return pathname;
  if (["/members", "/members/new", "/plans", "/reminders", "/scanner", "/attendance", "/transactions", "/settings", "/settings/staff"].includes(pathname)) return pathname;
  if (/^\/members\/[^/]+$/.test(pathname)) return "/members/[id]";
  if (/^\/members\/[^/]+\/(enroll|renew|pay|qr)$/.test(pathname)) return pathname.replace(/^\/members\/[^/]+/, "/members/[id]");
  if (/^\/plans\/[^/]+\/edit$/.test(pathname)) return "/plans/[id]/edit";
  if (/^\/payments\/[^/]+$/.test(pathname)) return "/payments/[id]";
  if (/^\/receipts\/[^/]+$/.test(pathname)) return "/receipts/[id]";
  if (/^\/scan\/[^/]+$/.test(pathname)) return "/scan/[token]";
  return null;
}

function filterAnalyticsEvent(event: import("posthog-js").CaptureResult) {
  const allowedEvents = new Set([
    "$pageview",
    "membership_renewed",
    "balance_collected",
    "member_email_action_completed",
    "email_send_requested",
  ]);
  if (!allowedEvents.has(event.event)) return null;

  const properties = event.properties as Record<string, unknown>;
  for (const key of Object.keys(properties)) {
    if (key !== "$current_url" && /(url|pathname|referrer|path)/i.test(key)) delete properties[key];
  }

  if (event.event === "$pageview") {
    try {
      const currentUrl = typeof properties.$current_url === "string" ? properties.$current_url : window.location.href;
      const route = analyticsRoute(new URL(currentUrl, window.location.origin).pathname);
      if (!route) return null;
      properties.$current_url = `${window.location.origin}${route}`;
    } catch {
      return null;
    }
  } else {
    delete properties.$current_url;
  }

  return event;
}

function capturePageview(posthog: typeof import("posthog-js").default, pathname: string) {
  const route = analyticsRoute(pathname);
  if (!projectKey || !route) return;

  posthog.capture("$pageview", {
    $current_url: `${window.location.origin}${route}`,
  });
}

if (projectKey) {
  import("posthog-js")
    .then(({ default: posthog }) => {
      posthog.init(projectKey, {
        api_host: host,
        autocapture: false,
        capture_performance: false,
        capture_pageview: false,
        capture_pageleave: false,
        before_send: filterAnalyticsEvent,
        disable_session_recording: true,
        persistence: "memory",
        save_campaign_params: false,
        save_referrer: false,
        property_denylist: [
          "$pathname",
          "$referrer",
          "$referring_domain",
          "$initial_referrer",
          "$initial_referring_domain",
          "$initial_current_url",
          "$search_keyword",
          "$initial_search_keyword",
          "$entry_current_url",
          "$entry_referrer",
          "$entry_referring_domain",
        ],
      });
      capture = (pathname) => capturePageview(posthog, pathname);
      captureEvent = (name, properties = {}) => posthog.capture(name, properties);
      capture(activePath);
    })
    .catch(() => {
      // Analytics initialization must never interfere with app startup.
    });
}

export function onRouterTransitionStart(url: string) {
  if (!projectKey) return;
  activePath = new URL(url, window.location.origin).pathname;
  capture?.(activePath);
}
