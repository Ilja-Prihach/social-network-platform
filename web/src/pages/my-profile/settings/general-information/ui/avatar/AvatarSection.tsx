import { ChangeEventHandler, RefObject } from 'react';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import styles from './AvatarSection.module.scss';

type AvatarControls = {
  fileInputRef: RefObject<HTMLInputElement | null>;
  isAvatarUploadPending: boolean;
  isAvatarDeletePending: boolean;
  onPhotoChange: ChangeEventHandler<HTMLInputElement>;
  onSelectPhotoClick: () => void;
  onDeleteAvatar: () => void;
};

type AvatarSectionProps = {
  avatarUrl: string | null;
  selectPhotoText: string;
} & (({ disabled: true } & Partial<AvatarControls>) | ({ disabled?: false } & AvatarControls));

export const AvatarSection = ({
  disabled = false,
  avatarUrl,
  selectPhotoText,
  fileInputRef,
  isAvatarUploadPending = false,
  isAvatarDeletePending = false,
  onPhotoChange,
  onSelectPhotoClick,
  onDeleteAvatar,
}: AvatarSectionProps) => {
  return (
    <div className={styles.avatar_col}>
      <div className={styles.avatar_preview}>
        <div
          className={styles.avatar_placeholder}
          role="img"
          aria-label="Profile avatar"
          style={avatarUrl ? { backgroundImage: `url("${avatarUrl}")` } : undefined}
        >
          {!avatarUrl && <Icon iconId="image-outline" className={styles.avatar_placeholder_icon} />}
        </div>
        {avatarUrl && !disabled && (
          <button
            type="button"
            className={styles.avatar_delete_button}
            onClick={onDeleteAvatar}
            aria-label="Delete profile photo"
            disabled={isAvatarDeletePending || isAvatarUploadPending}
          >
            <Icon iconId="avatar-delete-close" width="16" height="16" viewBox="0 0 16 16" />
          </button>
        )}
      </div>
      {!disabled && (
        <input
          ref={fileInputRef}
          className={styles.avatar_input}
          type="file"
          accept="image/png,image/jpeg"
          onChange={onPhotoChange}
        />
      )}
      <Button
        type="button"
        variant="outline"
        className={styles.photo_button}
        onClick={disabled ? undefined : onSelectPhotoClick}
        disabled={disabled || isAvatarUploadPending || isAvatarDeletePending}
      >
        {selectPhotoText}
      </Button>
    </div>
  );
};
