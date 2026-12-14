export function isNavigationItemActive(
  pathname: string | null,
  href: string,
  locale: string,
  ownProfileId?: number,
): boolean {
  if (!pathname) return false;
  let path = pathname.replace(/\/+$/, '') || '/';
  const localePrefix = `/${locale}`;
  if (path === localePrefix) path = '/';
  else if (path.startsWith(`${localePrefix}/`)) path = path.slice(localePrefix.length);
  const matches = (base: string) => path === base || path.startsWith(`${base}/`);
  if (href === '/feed' && path === '/') return true;
  if (href === '/my-profile' && ownProfileId !== undefined && matches(`/profile/${ownProfileId}`)) {
    return true;
  }
  return matches(href);
}
