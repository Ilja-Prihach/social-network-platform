import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { deleteProfileAvatar, uploadProfileAvatar } from '@/entities/profile';
import type { ProfileAvatar, UploadProfileAvatarResponse } from '@/entities/profile';
import type { ApiError } from '@/shared/api/types';
import { showAlert } from '@/shared/ui/Alert';
import { showModal } from '@/shared/ui/ModalWindow/ModalWindow';
import { type ProfileUpdateErrorResponse } from './profileUpdateError';

type UseProfileAvatarControllerParams = {
  profileAvatars?: ProfileAvatar[];
  isCurrentAccount: () => boolean;
  onAvatarsChanged: (avatars: ProfileAvatar[]) => Promise<void>;
  texts: {
    uploadSuccess: string;
    deleteSuccess: string;
    deleteFailed: string;
    uploadFormatError: string;
    uploadSizeError: string;
    uploadFailed: string;
    cropError: string;
    deleteModalTitle: string;
    deleteModalDescription: string;
    deleteModalYes: string;
    deleteModalNo: string;
  };
};

const pickProfileAvatar = (avatars?: ProfileAvatar[]) => {
  if (!avatars?.length) return null;
  return avatars.find((avatar) => avatar.width === 192)?.url ?? avatars[0].url ?? null;
};

export const useProfileAvatarController = ({
  profileAvatars,
  isCurrentAccount,
  onAvatarsChanged,
  texts,
}: UseProfileAvatarControllerParams) => {
  const active = useRef(true);
  const uploadAbort = useRef<AbortController | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      uploadAbort.current?.abort();
    };
  }, []);
  const isCurrent = () => active.current && isCurrentAccount();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [avatarModalError, setAvatarModalError] = useState<string | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [localAvatarPreviewUrl, setLocalAvatarPreviewUrl] = useState<string | null>(null);

  const avatarUploadMutation = useMutation<
    UploadProfileAvatarResponse,
    ApiError<ProfileUpdateErrorResponse>,
    File
  >({
    mutationFn: (file) => {
      uploadAbort.current = new AbortController();
      return uploadProfileAvatar(file, uploadAbort.current.signal);
    },
    onSuccess: async (result) => {
      if (!isCurrent()) return;
      showAlert(texts.uploadSuccess, 'success');
      await onAvatarsChanged(result.avatars);
    },
    onError: (error) => {
      if (!isCurrent() || uploadAbort.current?.signal.aborted) return;
      setAvatarModalError(
        error.status === 400
          ? texts.uploadFormatError
          : error.status === 413
            ? texts.uploadSizeError
            : texts.uploadFailed,
      );
    },
  });

  const deleteAvatarMutation = useMutation<void, ApiError>({
    mutationFn: deleteProfileAvatar,
    onSuccess: async () => {
      if (!isCurrent()) return;
      showAlert(texts.deleteSuccess, 'success');
      await onAvatarsChanged([]);
    },
    onError: () => {
      if (isCurrent()) showAlert(texts.deleteFailed, 'error');
    },
  });

  const isPending = avatarUploadMutation.isPending || deleteAvatarMutation.isPending;
  const avatarUrl = pickProfileAvatar(profileAvatars);
  const modalPreviewUrl = localAvatarPreviewUrl ?? avatarUrl;

  useEffect(() => {
    return () => {
      if (localAvatarPreviewUrl) {
        URL.revokeObjectURL(localAvatarPreviewUrl);
      }
    };
  }, [localAvatarPreviewUrl]);

  const onSelectPhotoClick = () => {
    if (isPending) return;
    setAvatarModalError(null);
    fileInputRef.current?.click();
  };

  const onPhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (isPending) return;
    const file = event.target.files?.[0];
    if (!file) return;

    const allowedTypes = new Set(['image/png', 'image/jpeg']);
    const maxFileSize = 10 * 1024 * 1024;

    if (!allowedTypes.has(file.type)) {
      setPendingAvatarFile(null);
      setLocalAvatarPreviewUrl(null);
      setAvatarModalError(texts.uploadFormatError);
      setIsAvatarModalOpen(true);
      event.target.value = '';
      return;
    }

    if (file.size > maxFileSize) {
      setPendingAvatarFile(null);
      setLocalAvatarPreviewUrl(null);
      setAvatarModalError(texts.uploadSizeError);
      setIsAvatarModalOpen(true);
      event.target.value = '';
      return;
    }

    setAvatarModalError(null);
    setLocalAvatarPreviewUrl(URL.createObjectURL(file));
    setPendingAvatarFile(file);
    setIsAvatarModalOpen(true);
    event.target.value = '';
  };

  const onCloseAvatarModal = () => {
    if (isPending) return;
    setAvatarModalError(null);
    setIsAvatarModalOpen(false);
    setPendingAvatarFile(null);
    setLocalAvatarPreviewUrl(null);
  };

  const onSaveAvatar = (file?: File) => {
    if (isPending || !isCurrent()) return;
    const fileToUpload = file ?? pendingAvatarFile;
    if (!fileToUpload) {
      fileInputRef.current?.click();
      return;
    }

    avatarUploadMutation.mutate(fileToUpload, {
      onSuccess: () => {
        if (isCurrent()) {
          setAvatarModalError(null);
          setIsAvatarModalOpen(false);
          setPendingAvatarFile(null);
          setLocalAvatarPreviewUrl(null);
        }
      },
    });
  };

  const onDeleteAvatar = () => {
    if (isPending || !isCurrent()) return;
    showModal({
      title: texts.deleteModalTitle,
      description: texts.deleteModalDescription,
      confirmText: texts.deleteModalYes,
      cancelText: texts.deleteModalNo,
      confirmVariant: 'outline',
      cancelVariant: 'primary',
      onConfirm: () => {
        if (isCurrent() && !isPending) deleteAvatarMutation.mutate();
      },
    });
  };

  return {
    fileInputRef,
    avatarUrl,
    modalPreviewUrl,
    avatarModalError,
    isAvatarModalOpen,
    pendingAvatarFile,
    isAvatarUploadPending: avatarUploadMutation.isPending,
    isAvatarDeletePending: deleteAvatarMutation.isPending,
    onSelectPhotoClick,
    onPhotoChange,
    onCloseAvatarModal,
    onSaveAvatar,
    onCropError: () => setAvatarModalError(texts.cropError),
    onDeleteAvatar,
  };
};
