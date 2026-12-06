import { useState } from 'react';
import Image from 'next/image';
import clsx from 'clsx';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import alertStyles from '@/shared/ui/Alert/Alert.module.scss';
import { useAvatarCrop } from './useAvatarCrop';
import styles from './AvatarUploadModal.module.scss';

type AvatarUploadModalProps = {
  isOpen: boolean;
  title: string;
  saveButtonText: string;
  closeButtonAriaLabel: string;
  previewAriaLabel: string;
  modalPreviewUrl: string | null;
  avatarModalError: string | null;
  isAvatarUploadPending: boolean;
  onCloseAvatarModal: () => void;
  pendingFile: File | null;
  onSaveAvatar: (file?: File) => void;
  onCropError: () => void;
};

export const AvatarUploadModal = ({
  isOpen,
  title,
  saveButtonText,
  closeButtonAriaLabel,
  previewAriaLabel,
  modalPreviewUrl,
  avatarModalError,
  isAvatarUploadPending,
  onCloseAvatarModal,
  pendingFile,
  onSaveAvatar,
  onCropError,
}: AvatarUploadModalProps) => {
  const [isPreparingCrop, setIsPreparingCrop] = useState(false);
  const busy = isAvatarUploadPending || isPreparingCrop;
  const close = () => {
    if (!busy) onCloseAvatarModal();
  };
  const CROP_SIZE = 316;
  const OUTPUT_SIZE = 512;

  const { naturalSize, offset, scale, onPointerDown, onPointerMove, onPointerUp, buildCroppedFile } =
    useAvatarCrop({
      modalPreviewUrl,
      pendingFile,
      cropSize: CROP_SIZE,
      outputSize: OUTPUT_SIZE,
    });

  const handleSave = async () => {
    if (busy) return;
    if (!pendingFile) {
      onSaveAvatar();
      return;
    }

    setIsPreparingCrop(true);
    try {
      const cropped = await buildCroppedFile();
      if (!cropped) {
        onCropError();
        return;
      }
      onSaveAvatar(cropped);
    } catch {
      onCropError();
    } finally {
      setIsPreparingCrop(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className={styles.avatar_modal_overlay} onClick={close}>
      <div className={styles.avatar_modal} onClick={(event) => event.stopPropagation()}>
        <div className={styles.avatar_modal_header}>
          <h2 className={styles.avatar_modal_title}>{title}</h2>
          <button
            type="button"
            className={styles.avatar_modal_close}
            disabled={busy}
            onClick={close}
            aria-label={closeButtonAriaLabel}
          >
            <Icon iconId="close-outline" />
          </button>
        </div>
        <div className={styles.avatar_modal_divider} />
        {avatarModalError && (
          <div className={styles.avatar_modal_error_container}>
            <div className={clsx(alertStyles.alert, alertStyles.error, styles.avatar_modal_error)}>
              {avatarModalError}
            </div>
          </div>
        )}
        <div className={styles.avatar_modal_preview}>
          <div
            className={styles.avatar_modal_preview_stage}
            style={modalPreviewUrl ? { backgroundImage: `url("${modalPreviewUrl}")` } : undefined}
          >
            {modalPreviewUrl && <div className={styles.avatar_modal_preview_blur} />}
            <div
              className={styles.avatar_modal_preview_image}
              inert={busy}
              role="img"
              aria-label={previewAriaLabel}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerLeave={onPointerUp}
            >
              {modalPreviewUrl && naturalSize.width > 0 ? (
                <Image
                  unoptimized
                  loading="eager"
                  width={naturalSize.width}
                  height={naturalSize.height}
                  src={modalPreviewUrl}
                  alt=""
                  className={styles.avatar_modal_preview_img}
                  style={{
                    transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                  }}
                />
              ) : (
                <Icon iconId="image-outline" className={styles.avatar_modal_preview_icon} />
              )}
            </div>
          </div>
        </div>
        <div className={styles.avatar_modal_footer}>
          <Button
            type="button"
            className={styles.avatar_modal_action}
            onClick={handleSave}
            disabled={busy}
          >
            {saveButtonText}
          </Button>
        </div>
      </div>
    </div>
  );
};
