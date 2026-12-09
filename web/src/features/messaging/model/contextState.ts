// A confirmed loss of access invalidates the displayed window, even while
// React Query retains the last successful response after a refetch failure.
export function visibleContextData<T>(data: T, errorStatus?: number): T | undefined {
  return errorStatus === 401 || errorStatus === 403 || errorStatus === 404 ? undefined : data;
}
