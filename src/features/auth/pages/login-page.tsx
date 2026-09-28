import { gsap } from "gsap";
import { useEffect, useLayoutEffect, useRef } from "react";
import "@/features/auth/styles/login-page.css";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Quiet contour field for the brand side; each path drifts slowly (CSS) and draws in once.
const contours = Array.from({ length: 9 }, (_, i) => {
  const y = 90 + i * 70;
  const a = 26 + (i % 3) * 14;
  return `M-40 ${y} C 160 ${y - a}, 300 ${y + a}, 460 ${y - a / 2} S 760 ${y + a}, 900 ${y}`;
});

/**
 * Sign-in page before the SSO hand-off: a brand panel on one side, a single clear action on
 * the other. Distinct from the status/error screens on purpose.
 */
export function LoginScreen({
  signedIn,
  loginHref,
  returnTo,
}: {
  signedIn: boolean;
  loginHref: string;
  returnTo: string;
}) {
  const root = useRef<HTMLElement>(null);

  useIsomorphicLayoutEffect(() => {
    const scope = root.current;
    if (!scope) return;
    const context = gsap.context(() => {
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        gsap
          .timeline({ defaults: { ease: "power3.out" } })
          .from(".login__ring circle", {
            strokeDashoffset: 264,
            duration: 0.9,
            ease: "power2.inOut",
          })
          .from(".login__dot", { scale: 0, duration: 0.4, ease: "back.out(2.4)" }, 0.55)
          .from(
            ".login__contours path",
            { strokeDashoffset: 1200, duration: 2.2, stagger: 0.08, ease: "power2.out" },
            0.1,
          )
          .from(".login__word span", { yPercent: 105, duration: 0.9, stagger: 0.08 }, 0.3)
          .from(".login__reveal", { y: 14, autoAlpha: 0, duration: 0.7, stagger: 0.07 }, 0.35);
      });
    }, scope);
    return () => context.revert();
  }, []);

  return (
    <main className="login" ref={root} aria-labelledby="login-title">
      <section className="login__brand" aria-hidden="true">
        <svg className="login__contours" viewBox="0 0 860 720" preserveAspectRatio="xMidYMid slice">
          {contours.map((d, i) => (
            <path key={d} d={d} pathLength={1200} style={{ animationDelay: `${i * -2.3}s` }} />
          ))}
        </svg>
        <a className="login__mark" href="/" tabIndex={-1}>
          <svg className="login__ring" viewBox="0 0 88 88" fill="none">
            <circle cx="44" cy="44" r="42" strokeWidth="3.9" pathLength={264} />
          </svg>
          <span>H</span>
          <i className="login__dot" />
        </a>
        <div className="login__brand-foot">
          <p className="login__word">
            <span>HSU</span>
            <span>LAB.</span>
          </p>
          <p className="login__affiliation">國立成功大學 / 敏求智慧運算學院</p>
        </div>
      </section>

      <section className="login__panel">
        <a className="login__back login__reveal" href="/">
          <span aria-hidden="true">←</span> 回到網站首頁
        </a>
        <div className="login__body">
          <p className="login__eyebrow login__reveal">HSULAB · WORKSPACE</p>
          <h1 id="login-title" className="login__title login__reveal">
            {signedIn ? "歡迎回來" : "登入網站管理"}
          </h1>
          <p className="login__lede login__reveal">
            {signedIn
              ? "你已經登入，可以直接進入工作區。若要切換帳號，請先到單一入口登出。"
              : "撰寫文章、更新成果與個人頁，以及管理行事曆和預約。"}
          </p>
          <a className="login__primary login__reveal" href={signedIn ? returnTo : loginHref}>
            <span>{signedIn ? "進入網站管理" : "以 HsuLab 帳號登入"}</span>
            <span className="login__arrow" aria-hidden="true">
              →
            </span>
          </a>
          {!signedIn && (
            <dl className="login__notes login__reveal">
              <div>
                <dt>登入方式</dt>
                <dd>透過 HsuLab 單一入口，使用 Passkey 或電子郵件驗證碼。</dd>
              </div>
              <div>
                <dt>還沒有帳號</dt>
                <dd>帳號由實驗室管理員開通，請與管理員聯絡。</dd>
              </div>
            </dl>
          )}
        </div>
      </section>
    </main>
  );
}
