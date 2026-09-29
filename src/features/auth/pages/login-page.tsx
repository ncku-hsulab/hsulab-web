import "@/features/auth/styles/login-page.css";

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
      {/* The lab's own identity, as on the homepage: mark, wordmark, affiliation. Static. */}
      <section className="login__brand" aria-hidden="true">
        <span className="login__orbit">
          <svg viewBox="0 0 200 200" fill="none">
            <circle cx="100" cy="100" r="99" stroke="currentColor" strokeWidth="0.5" />
            <circle cx="100" cy="100" r="72" stroke="currentColor" strokeWidth="0.35" />
          </svg>
          <span className="login__orbit-dot" />
        </span>
        <span className="login__mark">
          H<span className="login__mark-dot" />
        </span>
        <div>
          <p className="login__affiliation">國立成功大學 / 敏求智慧運算學院</p>
          <p className="login__wordmark">
            HSU<span>LAB.</span>
          </p>
        </div>
      </section>

      <section className="login__panel">
        <a className="login__back" href="/">
          <span aria-hidden="true">←</span> 回到網站
        </a>
        <div className="login__form">
          <h1 id="login-title">{signedIn ? "你已登入" : "登入網站管理"}</h1>
          <p className="login__note">
            {signedIn
              ? "可以直接進入網站管理；要切換帳號請先到單一入口登出。"
              : "使用 HsuLab 單一入口帳號登入。"}
          </p>
          <a className="login__primary" href={signedIn ? returnTo : loginHref}>
            <span>{signedIn ? "進入網站管理" : "以 HsuLab 帳號登入"}</span>
            <span className="login__arrow" aria-hidden="true">
              →
            </span>
          </a>
        </div>
        <p className="login__foot">HsuLab · Workspace</p>
      </section>
    </main>
  );
}
