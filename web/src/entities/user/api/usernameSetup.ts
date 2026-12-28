import { baseApi } from '@/shared/api/baseApi';

export function saveUsername(userName: string, viewer: string): Promise<void> {
  return baseApi<void>('/api/v1/users/profile/username', {
    method: 'PUT',
    headers: { 'X-CSRF-Protection': '1', 'X-Expected-Viewer': viewer },
    body: { userName: userName.trim() },
  });
}
