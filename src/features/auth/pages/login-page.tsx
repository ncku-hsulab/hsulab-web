import type { CSSProperties, PointerEvent } from "react";
import "@/features/auth/styles/login-page.css";

// The homepage's research tags, repeated in the brand panel's ticker.
const fields = [
  "COMPUTER VISION",
  "DEEP LEARNING",
  "NLP",
  "BIOMEDICAL TEXT MINING",
  "HEALTH",
  "SPORTS",
];
const wordmark = ["H", "S", "U", "L", "A", "B", "."];

/** Pointer position inside the brand panel as -1…1, read by the CSS parallax. */
function trackPointer(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty(
    "--px",
    String(((event.clientX - box.left) / box.width) * 2 - 1),
  );
  event.currentTarget.style.setProperty(
    "--py",
    String(((event.clientY - box.top) / box.height) * 2 - 1),
  );
}

/** The website's sign-in page before handing off to the HsuLab single sign-on. */
export function LoginPage({
  signedIn,
  loginHref,
  returnTo,
}: {
  signedIn: boolean;
  loginHref: string;
  returnTo: string;
}) {
  return (
    <main className="login" aria-labelledby="login-title">
      {/* The lab's own identity, as on the homepage: mark, wordmark, affiliation, fields. */}
      <section className="login__brand" aria-hidden="true" onPointerMove={trackPointer}>
        {/* The logo's ring, enlarged: drawn once, then its dot keeps a slow orbit. */}
        <span className="login__orbit">
          <svg viewBox="0 0 200 200" fill="none">
            <circle
              cx="100"
              cy="100"
              r="99"
              stroke="currentColor"
              strokeWidth="0.5"
              pathLength={100}
            />
            <circle
              cx="100"
              cy="100"
              r="72"
              stroke="currentColor"
              strokeWidth="0.35"
              pathLength={100}
            />
          </svg>
          <span className="login__orbit-dot" />
        </span>
        <span className="login__mark">
          <svg viewBox="0 0 88 88" fill="none">
            <circle cx="44" cy="44" r="42" stroke="currentColor" strokeWidth="4.4" />
          </svg>
          <span className="login__mark-letter">H</span>
          <span className="login__mark-dot" />
        </span>

        <div className="login__identity">
          <p className="login__affiliation">國立成功大學 / 敏求智慧運算學院</p>
          <p className="login__wordmark">
            {wordmark.map((letter, index) => (
              <span key={index} className="login__glyph" style={{ "--i": index } as CSSProperties}>
                <span className={index > 2 ? "is-accent" : undefined}>{letter}</span>
              </span>
            ))}
          </p>
        </div>

        <div className="login__ticker">
          {[0, 1].map((copy) => (
            <p key={copy}>
              {fields.map((field) => (
                <span key={field}>{field}</span>
              ))}
            </p>
          ))}
        </div>
      </section>

      <section className="login__panel">
        <a className="login__back login__rise" href="/">
          <span aria-hidden="true">←</span> 回到網站
        </a>
        <div className="login__form">
          <h1 id="login-title" className="login__rise">
            {signedIn ? "你已登入" : "登入網站管理"}
          </h1>
          <p className="login__note login__rise">
            {signedIn
              ? "可以直接進入網站管理；要切換帳號請先到單一入口登出。"
              : "使用 HsuLab 單一入口帳號，以 Passkey 或電子郵件驗證碼登入。"}
          </p>
          <a className="login__primary login__rise" href={signedIn ? returnTo : loginHref}>
            <span>{signedIn ? "進入網站管理" : "以 HsuLab 帳號登入"}</span>
            <span className="login__arrow" aria-hidden="true">
              →
            </span>
          </a>
        </div>
        <p className="login__foot login__rise">HsuLab · Workspace</p>
      </section>
    </main>
  );
}
