"use client";
// The header's "Sign in" / "Account" link (D-073). The root layout isn't re-rendered when you move between
// pages, and the sign-in email opens a new tab, so the tab you started in kept saying "Sign in" and sent
// people to sign in again. This checks the session after each move and whenever the tab comes back into
// view, and every page load tells the site's other tabs to check. When the answer changes while you were
// away, the page refreshes too.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";

const CHANNEL = "aheadways-auth";
const listeners = new Set<() => void>();
let known: boolean | null = null; // the latest answer this tab has, shared by every AccountLink on the page
let pending: Promise<boolean | null> | null = null;

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** Asks the server (callers at the same moment share one request). True when the answer changed. */
async function recheck(): Promise<boolean> {
  pending ??= fetch("/api/auth/me", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<{ signedIn: boolean }>) : null))
    .then((r) => (r ? r.signedIn : null))
    .catch(() => null)
    .finally(() => {
      pending = null;
    });
  const answer = await pending;
  if (answer === null || answer === known) return false;
  known = answer;
  listeners.forEach((l) => l());
  return true;
}

export function AccountLink({ initial, className, announce = false }: { initial: boolean; className: string; announce?: boolean }) {
  if (typeof window !== "undefined" && known === null) known = initial;
  const signedIn = useSyncExternalStore(subscribe, () => known ?? initial, () => initial);
  const pathname = usePathname();
  const router = useRouter();
  const moved = useRef(false);

  // After moving to another page: the new page is fresh, only this link might not be.
  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    void recheck();
  }, [pathname]);

  // Back from another tab or app (the sign-in email), or told by another tab: refresh if it changed.
  useEffect(() => {
    const again = async () => {
      if (await recheck()) router.refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void again();
    };
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
    // Only a different answer is news; this page's own announcement isn't.
    if (channel) channel.onmessage = (e: MessageEvent<{ signedIn?: boolean }>) => {
      if (e.data?.signedIn !== known) void again();
    };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      channel?.close();
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);

  // A page load tells the other tabs, so signing in from the email updates the tab you started in.
  useEffect(() => {
    if (!announce || typeof BroadcastChannel === "undefined") return;
    const c = new BroadcastChannel(CHANNEL);
    c.postMessage({ signedIn: initial });
    c.close();
  }, [announce, initial]);

  return (
    <Link href={signedIn ? "/account" : "/login"} className={className}>
      {signedIn ? "Account" : "Sign in"}
    </Link>
  );
}
