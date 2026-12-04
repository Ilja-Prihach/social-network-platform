import type { postImageUploads } from '../../infrastructure/database/schema';

export const profileAvatarUrl = (id: string): string => `/api/v1/users/profile/avatar/${id}`;

export function profileAvatar(
  image: Pick<
    typeof postImageUploads.$inferSelect,
    'id' | 'width' | 'height' | 'fileSize' | 'createdAt'
  >,
) {
  return {
    url: profileAvatarUrl(image.id),
    width: image.width,
    height: image.height,
    fileSize: image.fileSize,
    createdAt: image.createdAt.toISOString(),
  };
}
