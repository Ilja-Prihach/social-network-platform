import { ChangeEventHandler, RefObject } from 'react';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import styles from './AvatarSection.module.scss';
import { useDictionary } from 'next-intlayer';
import generalInformationContent from '../../general-information.content';

const CameraIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    aria-hidden="true"
  >
    <path d="M4 6h4l2-3h4l2 3h4a1 1 0 0 1 1 1v13H3V7a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13" r="4" />
  </svg>
);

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
  const content = useDictionary(generalInformationContent);
  return (
    <div className={styles.avatar_col}>
      <div className={styles.avatar_preview}>
        <div
          className={styles.avatar_placeholder}
          role="img"
          aria-label={content.avatarLabel.value}
          style={avatarUrl ? { backgroundImage: `url("${avatarUrl}")` } : undefined}
        >
          {!avatarUrl && <Icon iconId="image-outline" className={styles.avatar_placeholder_icon} />}
        </div>
        {!disabled && (
          <button
            type="button"
            className={styles.camera_button}
            onClick={onSelectPhotoClick}
            disabled={isAvatarUploadPending || isAvatarDeletePending}
            aria-label={selectPhotoText}
          >
            <CameraIcon />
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
        <CameraIcon />
        {avatarUrl ? content.changeProfilePhoto : selectPhotoText}
      </Button>
      {avatarUrl && !disabled && (
        <button
          type="button"
          className={styles.avatar_delete_button}
          onClick={onDeleteAvatar}
          disabled={isAvatarDeletePending || isAvatarUploadPending}
        >
          {content.deleteAvatarLabel}
        </button>
      )}
      {!disabled && <p className={styles.file_hint}>{content.avatarFileHint}</p>}
    </div>
  );
};
