'use client';

import { SidebarShell } from '@layout-ui/sidebar-shell';
import styles from './Sidebar.module.scss';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { usePathname } from 'next/navigation';
import { useDictionary } from 'next-intlayer';
import sidebarContent from '../../sidebar.content';
import { SignOutButton } from '@/features/auth/sign-out';
import { useMessagingRealtime } from '@/features/messaging';

export const Sidebar = () => {
  const pathname = usePathname();
  const content = useDictionary(sidebarContent);
  const realtime = useMessagingRealtime();

  const navItems = [
    { href: '/feed', label: content.feed.value, icon: 'home-outline', iconActive: 'home' },
    {
      href: '/create',
      label: content.create.value,
      icon: 'plus-square-outline',
      iconActive: 'plus-square',
    },
    {
      href: '/my-profile',
      label: content.myProfile.value,
      icon: 'person-outline',
      iconActive: 'person',
    },
    {
      href: '/messenger',
      label: content.messenger.value,
      icon: 'message-circle-outline',
      iconActive: 'message-circle',
    },
    {
      href: '/search',
      label: content.search.value,
      icon: 'search-outline',
      iconActive: 'search-outline',
    },
  ];

  const toolsItems = [
    {
      href: '/statistics',
      label: content.statistics.value,
      icon: 'trending-up-outline',
      iconActive: 'trending-up-outline',
    },
    {
      href: '/favorites',
      label: content.favorites.value,
      icon: 'bookmark-outline',
      iconActive: 'bookmark',
    },
  ];

  const renderNavItem = (href: string, label: string, icon: string, iconActive: string) => {
    const isActive = pathname === href;
    // const isActive = true;
    return (
      <li key={href}>
        <Button
          href={href}
          variant="sidebar"
          className={`${styles.sidebar_button} ${isActive ? styles.active : ''}`}
        >
          <div className={styles.svg}>
            <Icon iconId={isActive ? iconActive : icon} />
            {href === '/messenger' && realtime.unread > 0 && (
              <span className={styles.unread_badge}>
                {realtime.unread > 99 ? '99+' : realtime.unread}
              </span>
            )}
          </div>
          <span>{label}</span>
        </Button>
      </li>
    );
  };

  return (
    <SidebarShell
      primary={navItems.map((item) =>
        renderNavItem(item.href, item.label, item.icon, item.iconActive),
      )}
      secondary={toolsItems.map((item) =>
        renderNavItem(item.href, item.label, item.icon, item.iconActive),
      )}
      footer={
        <li>
          <SignOutButton
            label={content.logOut.value}
            modalTitle={content.logOutModalTitle.value}
            modalDescriptionWithEmail={content.logOutModalDescriptionWithEmail.value}
            modalDescription={content.logOutModalDescription.value}
            modalConfirmText={content.logOutModalYes.value}
            modalCancelText={content.logOutModalNo.value}
            className={styles.sidebar_button}
            iconClassName={styles.svg}
          />
        </li>
      }
    />
  );
};
