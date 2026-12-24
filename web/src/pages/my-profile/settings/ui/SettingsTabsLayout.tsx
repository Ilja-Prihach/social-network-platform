'use client';

import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { useDictionary } from 'next-intlayer';
import { useLocale } from 'next-intlayer';
import { usePathname } from 'next/navigation';
import type { PropsWithChildren } from 'react';
import settingsTabsContent from '../settings-tabs.content';
import styles from './SettingsTabsLayout.module.scss';
import { ProfileUnavailable } from '@/entities/user/ui/ProfileUnavailable';

type DictionaryText = string | { value: string };
const toText = (value: DictionaryText): string => (typeof value === 'string' ? value : value.value);

export function SettingsTabsLayout({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const { locale } = useLocale();
  const content = useDictionary(settingsTabsContent);

  const tabs = [
    {
      href: '/my-profile/settings/general-information',
      label: toText(content.generalInformation),
    },
    {
      href: '/my-profile/settings/devices',
      label: toText(content.device),
    },
    {
      href: '/my-profile/settings/account-management',
      label: toText(content.accountManagement),
    },
    { href: '/my-profile/settings/notifications', label: toText(content.notifications) },
    {
      href: '/my-profile/settings/my-payments',
      label: toText(content.myPayments),
    },
  ] as const;

  return (
    <section className={styles.page}>
      <nav className={styles.tabs_row} aria-label={content.navigationLabel.value}>
        {tabs.map((tab) => {
          const localizedHref = getLocalizedUrl(tab.href, locale);
          const isActive = pathname === localizedHref;

          return (
            <Link
              key={tab.href}
              href={localizedHref}
              className={`${styles.tab} ${isActive ? styles.tab_active : ''}`}
              title={tab.label}
              aria-current={isActive ? 'page' : undefined}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {tabs
        .filter(
          (tab) =>
            tab.href === '/my-profile/settings/account-management' ||
            tab.href === '/my-profile/settings/my-payments',
        )
        .some((tab) => pathname === getLocalizedUrl(tab.href, locale)) ? (
        <ProfileUnavailable />
      ) : (
        children
      )}
    </section>
  );
}
