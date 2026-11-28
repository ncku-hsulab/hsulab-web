import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useI18n } from "@/lib/i18n/use-i18n";
import {
  consentChangeEvent,
  cookieSettingsEvent,
  saveConsent,
  storedConsent,
  type ConsentChoice,
} from "@/features/analytics/lib/consent";
import { HOME_INTRO_END } from "@/features/home/lib/intro-lifecycle";
import "@/features/analytics/styles/cookie-notice.css";

/**
 * The analytics cookie question: a small notice at the bottom on the first visit, with two
 * equal buttons. It never blocks the page or takes focus on its own; 「Cookie 設定」 in the
 * footer reopens it with the current choice marked and focus moved into it. Rendered only
 * in the browser (the choice lives in localStorage), and only where the tracker runs.
 */
function subscribe(onChange: () => void) {
  window.addEventListener(consentChangeEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(consentChangeEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// The homepage's first-load intro covers the screen; the notice waits until it ends.
const introEvent = HOME_INTRO_END;
function subscribeIntro(onChange: () => void) {
  document.addEventListener(introEvent, onChange);
  return () => document.removeEventListener(introEvent, onChange);
}
const introOver = () => !document.documentElement.classList.contains("intro");

export function CookieNotice() {
  const { t, format } = useI18n();
  // "pending" on the server and during hydration: the notice renders only in the browser.
  const choice = useSyncExternalStore<ConsentChoice | null | "pending">(
    subscribe,
    storedConsent,
    () => "pending",
  );
  const ready = useSyncExternalStore(subscribeIntro, introOver, () => false);
  const [requested, setRequested] = useState(false);
  // Closes after an answer even where storage is blocked and the choice cannot be kept.
  const [answered, setAnswered] = useState(false);
  const region = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const textId = useId();
  const open = requested || (choice === null && !answered && ready);

  useEffect(() => {
    const reopen = () => {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setRequested(true);
    };
    window.addEventListener(cookieSettingsEvent, reopen);
    return () => window.removeEventListener(cookieSettingsEvent, reopen);
  }, []);

  const close = useCallback(() => {
    setRequested(false);
    opener.current?.focus({ preventScroll: true });
  }, []);

  // A reopened notice takes focus and closes on Escape like a dialog; the first-visit one
  // stays out of the way and waits for a choice.
  useEffect(() => {
    if (!requested) return;
    region.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [requested, close]);

  const choose = (next: ConsentChoice) => {
    saveConsent(next);
    setAnswered(true);
    if (requested) close();
  };

  if (!open || choice === "pending") return null;
  return (
    <section
      ref={region}
      className="cookie-notice"
      aria-label={t.cookies.label}
      aria-describedby={textId}
      tabIndex={-1}
    >
      <div id={textId} className="cookie-notice__text">
        <p>{t.cookies.text}</p>
        <p className="cookie-notice__detail">{t.cookies.detail}</p>
        {requested && choice && (
          <p className="cookie-notice__detail">
            {format(t.cookies.current, {
              choice: choice === "granted" ? t.cookies.accept : t.cookies.decline,
            })}
          </p>
        )}
      </div>
      <div className="cookie-notice__actions">
        <button
          type="button"
          data-current={requested && choice === "denied" ? "" : undefined}
          onClick={() => choose("denied")}
        >
          {t.cookies.decline}
        </button>
        <button
          type="button"
          data-current={requested && choice === "granted" ? "" : undefined}
          onClick={() => choose("granted")}
        >
          {t.cookies.accept}
        </button>
      </div>
    </section>
  );
}
