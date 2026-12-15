'use client';

import { LanguageSelect } from '@i18n-ui/language-select';
import { HeaderShell } from '@layout-ui/header-shell';
import { Button } from '@/shared/ui/Button/Button';
import styles from './Header.module.scss';
import { useDictionary } from 'next-intlayer';
import headerContent from '../../header.content';
import { useMe } from '@/features/auth/model/useMe';
import { usePathname } from 'next/navigation';
import type { MeResponse } from '@/entities/user/api/me';
import { HeaderNotifications } from '../HeaderNotifications/HeaderNotifications';
import { ThemeSwitcher } from '@/features/theme/ui/ThemeSwitcher';
import { Icon } from '@/shared/ui/Icon';

type HeaderProps = {
  initialMe?: MeResponse | null;
};

export const Header = ({ initialMe }: HeaderProps) => {
  const content = useDictionary(headerContent);
  const { data: me, isPending, isError } = useMe();
  const pathname = usePathname();
  const hideAuthActions = Boolean(
    pathname?.includes('/sign-in') ||
    pathname?.includes('/sign-up') ||
    pathname?.includes('/forgot-password'),
  );
  const resolvedMe = me === undefined ? initialMe : me;
  const authResolved = initialMe !== undefined || !isPending;
  const showAuthSkeleton = !authResolved && !hideAuthActions;

  return (
    <HeaderShell
      logo={
        <div className={styles.brand} title="SocialNetwork-AI">
          <span className={styles.brand_icon} aria-hidden>
            <Icon iconId="message-circle-outline" width="20" height="20" />
          </span>
          <span className={styles.brand_name}>SocialNetwork-AI</span>
        </div>
      }
      controls={
        <div className={styles.controls} data-header-auth-layout={!resolvedMe && !hideAuthActions}>
          <div className={styles.utilities}>
            {resolvedMe && (
              <HeaderNotifications key={resolvedMe.userId} userId={resolvedMe.userId} />
            )}
            <ThemeSwitcher />
            <div data-header-language>
              <LanguageSelect />
            </div>
          </div>
          {showAuthSkeleton && (
            <div className={styles.actions} aria-hidden>
              <div className={styles.header_skeleton_circle} />
              <div className={styles.header_skeleton_button} />
              <div className={styles.header_skeleton_button} />
            </div>
          )}
          {!resolvedMe && !isPending && !isError && !hideAuthActions && (
            <div className={styles.actions}>
              <Button href="/sign-in" variant="text" className={styles.action_button}>
                {content.logIn}
              </Button>
              <Button href="/sign-up" variant="primary" className={styles.action_button}>
                {content.signUp}
              </Button>
            </div>
          )}
        </div>
      }
    />
  );
};
