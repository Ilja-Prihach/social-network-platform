import type { PostReaction } from '../model/types';
import { baseApi } from '@/shared/api/baseApi';

type PostImageDto = {
  uploadId: string;
  url: string;
  width: number;
  height: number;
  fileSize: number;
  createdAt: string;
};

type UploadedImageViewModel = {
  images: PostImageDto[];
};

export type UploadedPostImage = {
  uploadId: string;
  url: string;
  width: number;
  height: number;
};

type CreatePostPayload = {
  description: string | null;
  location?: string;
  childrenMetadata: Array<{ uploadId: string }>;
};

type UpdatePostPayload = {
  description: string;
};

export type CreatedPostDto = {
  id: number;
  description: string;
  location: string;
  images: PostImageDto[];
  createdAt: string;
};

async function uploadPostImage(file: File, signal?: AbortSignal): Promise<UploadedPostImage[]> {
  const formData = new FormData();
  formData.append('files', file);

  const response = await fetch('/api/v1/posts/image', {
    method: 'POST',
    body: formData,
    signal,
    headers: { 'X-CSRF-Protection': '1' },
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

  const payload = data as UploadedImageViewModel | null;
  const images = Array.isArray(payload?.images) ? payload.images : [];
  const mappedImages = images
    .map((image) => ({
      uploadId: image?.uploadId,
      url: image?.url,
      width: image?.width,
      height: image?.height,
    }))
    .filter(
      (image): image is UploadedPostImage =>
        typeof image.uploadId === 'string' &&
        image.uploadId.length > 0 &&
        typeof image.url === 'string' &&
        image.url.length > 0 &&
        Number.isFinite(image.width) &&
        image.width > 0 &&
        Number.isFinite(image.height) &&
        image.height > 0,
    );

  if (mappedImages.length !== 1) {
    throw {
      status: response.status,
      data: {
        message: 'Unable to upload one or more photos. Please try again',
      },
    };
  }

  return mappedImages;
}

export async function uploadPostImages(
  files: File[],
  signal?: AbortSignal,
): Promise<UploadedPostImage[]> {
  const uploaded: UploadedPostImage[] = [];
  try {
    // Keep each same-origin proxy request bounded to one 20 MiB file.
    for (const file of files) {
      signal?.throwIfAborted();
      uploaded.push(...(await uploadPostImage(file, signal)));
    }
    return uploaded;
  } catch (error) {
    await Promise.allSettled(uploaded.map((image) => deletePostImage(image.uploadId)));
    throw error;
  }
}

export async function createPost(payload: CreatePostPayload): Promise<CreatedPostDto> {
  return baseApi<CreatedPostDto>('/api/v1/posts', {
    headers: { 'X-CSRF-Protection': '1' },
    method: 'POST',
    body: payload,
  });
}

export async function deletePostImage(uploadId: string): Promise<void> {
  await baseApi<void>(`/api/v1/posts/image/${encodeURIComponent(uploadId)}`, {
    method: 'DELETE',
    headers: { 'X-CSRF-Protection': '1' },
  });
}

export async function deletePost(postId: string): Promise<void> {
  await baseApi<void>(`/api/v1/posts/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
    headers: { 'X-CSRF-Protection': '1' },
  });
}

export async function updatePost(postId: string, payload: UpdatePostPayload): Promise<void> {
  await baseApi<void>(`/api/v1/posts/${encodeURIComponent(postId)}`, {
    method: 'PUT',
    headers: { 'X-CSRF-Protection': '1' },
    body: payload,
  });
}

export type DraftPostImage = PostImageDto & { expiresAt: string };

export function getPostImageDraft(uploadIds: string[]): Promise<{ images: DraftPostImage[] }> {
  const query = new URLSearchParams();
  uploadIds.forEach((id) => query.append('uploadId', id));
  return baseApi(`/api/v1/posts/image/draft?${query}`);
}

export function savePostImageDraft(uploadIds: string[]): Promise<{ images: DraftPostImage[] }> {
  return baseApi('/api/v1/posts/image/draft', {
    method: 'POST',
    headers: { 'X-CSRF-Protection': '1' },
    body: { uploadIds },
  });
}

export async function renderPostPhoto(
  uploadId: string,
  settings: { aspectRatio: string; zoom: number; filterId: string },
  signal?: AbortSignal,
): Promise<UploadedPostImage> {
  const response = await fetch('/api/v1/posts/image/render', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' },
    body: JSON.stringify({ uploadId, ...settings }),
    signal,
  });
  const data = await response.json();
  if (!response.ok) throw { status: response.status, data };
  return data as UploadedPostImage;
}

export function setPostLike(postId: string, liked: boolean): Promise<PostReaction> {
  return baseApi<PostReaction>(`/api/v1/posts/${encodeURIComponent(postId)}/like`, {
    method: liked ? 'PUT' : 'DELETE',
    headers: { 'X-CSRF-Protection': '1' },
  });
}
