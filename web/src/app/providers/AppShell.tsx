'use client';

import { useState, type PropsWithChildren } from 'react';
import { usePathname } from 'next/navigation';
import { AppFrame } from '@layout-ui/app-frame';
import { ReactQueryProvider } from '@/app/providers/ReactQueryProvider';
import { Alert } from '@/shared/ui/Alert/Alert';
import { SvgSprite } from '@/shared/ui/SvgSprite';
import { ModalWindow } from '@/shared/ui/ModalWindow';
import { Header } from '@/widgets/header/ui/Header';
import { Sidebar } from '@/widgets/sidebar/ui/Sidebar';
import { useMe } from '@/features/auth/model/useMe';
import { useSessionActivity } from '@/features/auth/model/useSessionActivity';
import { usePushSessionSync } from '@/features/push-notifications';
import { MessagingRealtimeProvider } from '@/features/messaging';
import { UsernameSetup } from '@/features/auth/username-setup';
import styles from './AppShell.module.scss';
import type { MeResponse } from '@/entities/user/api/me';

type AppShellProps = PropsWithChildren<{ initialMe?: MeResponse | null }>;

export const AppShell = ({ children, initialMe }: AppShellProps) => (
  <ReactQueryProvider>
    <AppShellContent initialMe={initialMe}>{children}</AppShellContent>
  </ReactQueryProvider>
);

type AppShellContentProps = PropsWithChildren<{ initialMe?: MeResponse | null }>;

const AppShellContent = ({ children, initialMe }: AppShellContentProps) => {
  const pathname = usePathname();
  const { data: me, isPending } = useMe();
  const resolvedMe = me === undefined ? initialMe : me;
  const authResolved = initialMe !== undefined || !isPending;
  useSessionActivity(me);
  usePushSessionSync(me === undefined ? undefined : (me?.userId ?? null));
  const required = resolvedMe?.usernameSetupRequired === true;
  const [setupRoute, setSetupRoute] = useState(() => required && resolvedMe
    ? { userId: resolvedMe.userId, pathname } : null);
  const sameSetupRoute = Boolean(setupRoute && setupRoute.userId === resolvedMe?.userId &&
    setupRoute.pathname === pathname);
  // Keep the setup mounted after /me clears its flag, until Next commits the new route.
  // Adjust only when actor/path changes, so stale OAuth children cannot remount in between.
  if (required && resolvedMe && !sameSetupRoute) {
    setSetupRoute({ userId: resolvedMe.userId, pathname });
  } else if (setupRoute && !sameSetupRoute) {
    setSetupRoute(null);
  }
  const needsUsername = required || sameSetupRoute;
  const showSidebar = Boolean(resolvedMe) && !needsUsername;
  const showSidebarSkeleton = !authResolved;

  return (
    <MessagingRealtimeProvider key={me?.userId ?? 'guest'} viewer={me ?? null}>
      <div
        className={styles.shell}
        data-web-shell
        data-sidebar={showSidebar || showSidebarSkeleton}
      >
        <Alert />
        <SvgSprite />
        <ModalWindow />
        <AppFrame
          header={<Header initialMe={initialMe} />}
          sidebar={showSidebar ? <Sidebar profileId={resolvedMe?.profileId} /> : undefined}
          sidebarFallback={
            showSidebarSkeleton ? (
              <div className={styles.sidebar_skeleton} aria-hidden>
                <div className={styles.sidebar_skeleton_group}>
                  {Array.from({ length: 5 }).map((_, index) => (
                    <div key={`sidebar-main-${index}`} className={styles.sidebar_skeleton_item} />
                  ))}
                </div>
                <div className={styles.sidebar_skeleton_group}>
                  {Array.from({ length: 2 }).map((_, index) => (
                    <div key={`sidebar-tools-${index}`} className={styles.sidebar_skeleton_item} />
                  ))}
                </div>
                <div className={styles.sidebar_skeleton_footer}>
                  <div className={styles.sidebar_skeleton_item} />
                </div>
              </div>
            ) : undefined
          }
        >
          {!authResolved ? null : needsUsername && resolvedMe ? (
            <UsernameSetup key={resolvedMe.userId} viewer={resolvedMe} />
          ) : children}
        </AppFrame>
      </div>
    </MessagingRealtimeProvider>
  );
};
