import { useEffect, useMemo, useState } from 'react';

type NominatimResult = {
  place_id: number;
  name?: string;
  display_name: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    hamlet?: string;
    suburb?: string;
    county?: string;
    state?: string;
    country?: string;
  };
};

export type LocationSuggestion = {
  id: string;
  city: string;
  description: string;
};

type UseLocationSuggestionsArgs = {
  enabled: boolean;
  query: string;
};

export function useLocationSuggestions({ enabled, query }: UseLocationSuggestionsArgs): {
  suggestions: LocationSuggestion[];
  isLoading: boolean;
  isError: boolean;
} {
  const normalizedQuery = query.trim();
  const canSearch = enabled && normalizedQuery.length >= 2;
  // Each enabled/query generation owns its result, including after leaving and returning.
  const search = useMemo(
    () => ({ query: normalizedQuery, enabled: canSearch }),
    [normalizedQuery, canSearch],
  );
  const [result, setResult] = useState<{
    search: typeof search;
    suggestions: LocationSuggestion[];
    isError: boolean;
  } | null>(null);

  useEffect(() => {
    if (!search.enabled) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: search.query,
          format: 'jsonv2',
          addressdetails: '1',
          limit: '10',
          'accept-language': 'en',
        });

        const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Location search failed: ${response.status}`);
        }

        const data = (await response.json()) as NominatimResult[];
        const mapped = data.map((item) => {
          const city =
            item.address?.city ||
            item.address?.town ||
            item.address?.village ||
            item.address?.hamlet ||
            item.name ||
            item.display_name.split(',')[0] ||
            'Unknown';

          const descriptionParts = [
            item.address?.suburb,
            item.address?.county,
            item.address?.state,
            item.address?.country,
          ].filter(Boolean);

          return {
            id: String(item.place_id),
            city,
            description: descriptionParts.join(', ') || item.display_name,
          };
        });

        if (!controller.signal.aborted) {
          setResult({ search, suggestions: mapped, isError: false });
        }
      } catch (error) {
        if (!controller.signal.aborted && (error as Error).name !== 'AbortError') {
          setResult({ search, suggestions: [], isError: true });
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  const currentResult = result?.search === search ? result : null;
  return {
    suggestions: canSearch ? (currentResult?.suggestions ?? []) : [],
    isLoading: canSearch && !currentResult,
    isError: canSearch && Boolean(currentResult?.isError),
  };
}
