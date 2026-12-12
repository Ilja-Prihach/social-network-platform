export function searchText(value: string) {
  const text = value.trim();
  return Array.from(text).length >= 2 && Array.from(text).length <= 200 ? text : null;
}

export function visibleSearchItems<T>(
  data: { pages: { items: T[]; token: string }[] } | undefined,
  token: string,
  active: boolean,
  failed: boolean,
): T[] {
  if (!active || failed || !data?.pages.every(page => page.token === token)) return [];
  return data.pages.flatMap(page => page.items);
}

export function searchAnchor(value: string | null): string | null {
  return value && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null;
}
