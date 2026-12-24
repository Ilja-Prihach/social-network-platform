import { baseApi } from '@/shared/api/baseApi';
import type {
  FollowListKind,
  FollowPage,
  GetPublicProfilePostsParams,
  MyProfile,
  ProfilePostsPage,
  PublicProfile,
  UploadProfileAvatarResponse,
  UpdateProfileRequest,
} from '../model/types';
import {
  buildProfilePostsPath,
  mapProfilePostsPage,
  PROFILE_POSTS_PAGE_SIZE,
  type RawProfilePostsResponse,
} from './profileApi.shared';

export { PROFILE_POSTS_PAGE_SIZE };

export function getProfileFollows(
  profileId: number,
  kind: FollowListKind,
  cursor: string | null,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ pageSize: '20' });
  if (cursor) query.set('cursor', cursor);
  return baseApi<FollowPage>(`/api/v1/profiles/${profileId}/${kind}?${query}`, { signal });
}

export function getPublicProfile(profileId: number, signal?: AbortSignal) {
  return baseApi<PublicProfile>(`/api/v1/profiles/${profileId}`, { signal });
}

export function setProfileFollow(profileId: number, following: boolean) {
  return baseApi<void>(`/api/v1/profiles/${profileId}/follow`, {
    method: following ? 'PUT' : 'DELETE',
    headers: { 'X-CSRF-Protection': '1' },
    body: {},
  });
}

export function getMyProfile() {
  return baseApi<MyProfile>('/api/v1/users/profile');
}

export function updateProfile(data: UpdateProfileRequest) {
  return baseApi<void>('/api/v1/users/profile', {
    method: 'PUT',
    body: data,
    headers: { 'X-CSRF-Protection': '1' },
  });
}

export async function uploadProfileAvatar(
  file: File,
  signal?: AbortSignal,
): Promise<UploadProfileAvatarResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch('/api/v1/users/profile/avatar', {
    method: 'POST',
    headers: { 'X-CSRF-Protection': '1' },
    signal,
    body: formData,
  });

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    throw {
      status: response.status,
      data,
    };
  }

  return data as UploadProfileAvatarResponse;
}

export function deleteProfileAvatar() {
  return baseApi<void>('/api/v1/users/profile/avatar', {
    method: 'DELETE',
    headers: { 'X-CSRF-Protection': '1' },
  });
}

export async function getPublicProfilePostsPage({
  profileId,
  endCursorPostId,
  pageSize = PROFILE_POSTS_PAGE_SIZE,
}: GetPublicProfilePostsParams, signal?: AbortSignal, expectedViewerId?: string | null): Promise<ProfilePostsPage> {
  const data = await baseApi<RawProfilePostsResponse>(
    buildProfilePostsPath({ profileId, endCursorPostId, pageSize }),
    { signal, headers: expectedViewerId === undefined ? undefined : { 'X-Expected-Viewer': expectedViewerId ?? 'guest' } },
  );

  return mapProfilePostsPage(data, pageSize);
}
