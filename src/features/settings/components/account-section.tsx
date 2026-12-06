import { ArrowUpRight, Compass, Globe2, LogOut } from "lucide-react";
import { useRef } from "react";
import { ActionRow, NavigationRow, ProfileRow, Section } from "@ncku-hsulab/ui/list";
import { levelLabels, type WebsiteLevel } from "@/features/auth/lib/website-level";
import { portalUrl } from "@/features/auth/lib/portal-link";
import { useGettingStarted } from "@/features/getting-started/components/getting-started-provider";
import { attachPushEndpointOnSubmit } from "@/features/notifications/lib/push-client";
import { MemberAvatar } from "@/features/workspace/components/member-avatar";

/**
 * 個人設定's account rows on phones (< 768 px), where the shell has no avatar menu: the same
 * things as the sidebar's AccountMenu, placed as iOS Settings places them (the account at the
 * top, 登出 at the bottom).
 */
export function AccountProfile({
  account,
}: {
  account: { id?: string; displayName: string; level: WebsiteLevel };
}) {
  const name = account.displayName || "我的帳號";
  return (
    <Section label="帳號">
      <ProfileRow
        avatar={
          <MemberAvatar
            memberId={account.id}
            hasPhoto={Boolean(account.id)}
            name={name}
            className="size-12 text-base"
          />
        }
        name={name}
        subtitle={levelLabels[account.level]}
        href="/workspace/profile"
      />
    </Section>
  );
}

/** 開始使用, the public site and the single sign-on portal. */
export function AccountLinks() {
  const gettingStarted = useGettingStarted();
  const left = gettingStarted?.setup.progress.left ?? 0;
  return (
    <Section label="更多">
      {gettingStarted?.setup.ready && (
        <NavigationRow
          icon={Compass}
          title="開始使用"
          value={left > 0 ? `還有 ${left} 項` : undefined}
          onClick={gettingStarted.open}
        />
      )}
      <NavigationRow icon={Globe2} title="查看公開網站" href="/zh" external />
      {portalUrl && (
        <NavigationRow icon={ArrowUpRight} title="單一入口" href={portalUrl} external />
      )}
    </Section>
  );
}

/** 登出: a POST to /auth/logout that also detaches this device's push endpoint. */
export function SignOutSection() {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action="/auth/logout" method="post" onSubmit={attachPushEndpointOnSubmit}>
      <Section label="登出">
        <ActionRow
          icon={LogOut}
          label="登出"
          destructive
          onClick={() => form.current?.requestSubmit()}
        />
      </Section>
    </form>
  );
}
