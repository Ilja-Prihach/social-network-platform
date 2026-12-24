'use client';

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useDictionary, useLocale } from 'next-intlayer';
import { getLocalizedUrl } from 'intlayer';
import clsx from 'clsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DRAFT_STORAGE_KEY,
  MAX_FILE_SIZE,
  MAX_FILES_COUNT,
  clearDraft,
  filters,
  getCreatePostErrorMessage,
  ratio_to_value,
  readDraft,
  saveDraft,
  steps,
  toDraftPhotos,
  toPhotoItems,
  useCreatePostFlowStore,
  useLocationSuggestions,
  type CreateDraft,
  type PhotoItem,
} from '@/features/create-post';
import Image from 'next/image';
import { CreatePostPublishPanel } from '@/features/create-post/publish';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import {
  createPost,
  renderPostPhoto,
  deletePostImage,
  uploadPostImages,
  getPostImageDraft,
  savePostImageDraft,
} from '@/entities/post';
import { useMe } from '@/features/auth/model/useMe';
import type { ApiError } from '@/shared/api/types';
import { CreatePostDialogs } from './components/CreatePostDialogs';
import { CreatePostEditorContent } from './components/CreatePostEditorContent';
import { CreatePostHeader } from './components/CreatePostHeader';
import createPostFlowContent from '@/features/create-post/model/create-post-flow.content';
import styles from './CreatePostFlowWidget.module.scss';
import { getMyProfile, type MyProfile } from '@/entities/profile';

const myProfileQueryKey = ['my-profile-create-post'] as const;

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

const ALLOWED_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

const isAllowedImageFile = (file: File) => {
  if (ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) return true;

  const fileName = file.name.toLowerCase();
  return ALLOWED_IMAGE_EXTENSIONS.some((extension) => fileName.endsWith(extension));
};

export function CreatePostFlowWidget() {
  const router = useRouter();
  const [draftReplacementAccount, setDraftReplacementAccount] = useState<string | null>(null);
  const { locale } = useLocale();
  const file_input_ref = useRef<HTMLInputElement>(null);
  const photos_ref = useRef<PhotoItem[]>([]);
  const is_draft_bootstrapped_ref = useRef<string | null>(null);
  const operation_ref = useRef(0);
  const prepared_post_ref = useRef<{ key: string; ids: string[] } | null>(null);
  const queryClient = useQueryClient();
  const upload_abort_ref = useRef<AbortController | null>(null);
  const { data: me } = useMe();
  const accountId = me?.userId ?? null;
  const accountPending = me === undefined;
  const draftKey = accountId ? `${DRAFT_STORAGE_KEY}:${accountId}` : null;
  const pending_navigation_ref = useRef<string | null>(null);
  const allow_unload_ref = useRef(false);
  const location_wrap_ref = useRef<HTMLDivElement>(null);
  const crop_ratio_panel_ref = useRef<HTMLDivElement>(null);
  const crop_ratio_toggle_ref = useRef<HTMLButtonElement>(null);
  const crop_gallery_wrap_ref = useRef<HTMLDivElement>(null);
  const crop_gallery_toggle_ref = useRef<HTMLButtonElement>(null);
  const crop_zoom_panel_ref = useRef<HTMLDivElement>(null);
  const crop_zoom_toggle_ref = useRef<HTMLButtonElement>(null);
  const {
    account_id,
    setAccount,
    active_photo_id,
    aspect_ratio,
    description,
    filter_id,
    has_draft,
    is_publishing,
    is_uploading,
    location,
    photos,
    resetFlow,
    setActivePhotoId,
    setAspectRatio,
    setCropGalleryPage,
    setDescription,
    setFilterId,
    setHasDraft,
    setIsPublishing,
    setIsUploading,
    setLocation,
    setPhotos,
    setShowCloseConfirm,
    setShowCropGallery,
    setShowLocationSuggestions,
    setShowMobileRatio,
    setShowMobileZoom,
    setStep,
    setValidationMessage,
    setZoom,
    show_close_confirm,
    show_crop_gallery,
    show_location_suggestions,
    show_mobile_ratio,
    show_mobile_zoom,
    step,
    validation_message,
    zoom,
  } = useCreatePostFlowStore();

  const active_photo = useMemo(
    () => photos.find((photo) => photo.id === active_photo_id) ?? photos[0] ?? null,
    [active_photo_id, photos],
  );
  const {
    suggestions: location_suggestions,
    isLoading: is_location_loading,
    isError: is_location_error,
  } = useLocationSuggestions({
    enabled: step === 'publish' || step === 'upload',
    query: location,
  });
  const active_filter = filters.find((item) => item.id === filter_id)?.css ?? 'none';
  const crop_ratio = aspect_ratio === 'original' ? null : ratio_to_value[aspect_ratio];
  const myProfileQuery = useQuery<MyProfile, ApiError>({
    queryKey: [...myProfileQueryKey, accountId],
    enabled: Boolean(accountId),
    queryFn: getMyProfile,
    retry: false,
  });
  const profile = myProfileQuery.data;
  const dictionary = useDictionary(createPostFlowContent);
  const has_unsaved_changes =
    photos.length > 0 || description.trim().length > 0 || location.trim().length > 0;
  const profile_avatar = useMemo(() => {
    const avatars = profile?.avatars;
    if (!avatars?.length) return undefined;
    return avatars.find((avatar) => avatar.width === 192)?.url ?? avatars[0]?.url ?? undefined;
  }, [profile?.avatars]);

  useEffect(() => {
    if (accountPending) return;
    const operations = operation_ref;
    const uploads = upload_abort_ref;
    const prepared = prepared_post_ref;
    operations.current++;
    setAccount(accountId);
    is_draft_bootstrapped_ref.current = null;
    return () => {
      operations.current++;
      uploads.current?.abort();
      const unused = prepared.current;
      prepared.current = null;
      if (unused) void Promise.allSettled(unused.ids.map(deletePostImage));
      setIsUploading(false);
      setIsPublishing(false);
    };
  }, [accountId, accountPending, setAccount, setIsUploading, setIsPublishing]);

  useEffect(() => {
    photos_ref.current = photos;
  }, [photos]);

  const release_revokable_photos = useCallback((items: PhotoItem[]) => {
    items.forEach((photo) => {
      if (photo.revokable) {
        URL.revokeObjectURL(photo.preview_url);
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      release_revokable_photos(photos_ref.current);
    };
  }, [release_revokable_photos]);

  useEffect(() => {
    const handle_click_outside = (event: MouseEvent) => {
      if (!location_wrap_ref.current) return;
      if (!location_wrap_ref.current.contains(event.target as Node)) {
        setShowLocationSuggestions(false);
      }
    };

    document.addEventListener('mousedown', handle_click_outside);

    return () => {
      document.removeEventListener('mousedown', handle_click_outside);
    };
  }, [setShowLocationSuggestions]);

  useEffect(() => {
    const handle_click_outside_crop_panels = (event: MouseEvent) => {
      const target = event.target as Node;

      if (show_crop_gallery) {
        const clicked_inside_gallery = crop_gallery_wrap_ref.current?.contains(target) ?? false;
        const clicked_gallery_toggle = crop_gallery_toggle_ref.current?.contains(target) ?? false;

        if (!clicked_inside_gallery && !clicked_gallery_toggle) {
          setShowCropGallery(false);
        }
      }

      if (show_mobile_ratio) {
        const clicked_inside_ratio_panel = crop_ratio_panel_ref.current?.contains(target) ?? false;
        const clicked_ratio_toggle = crop_ratio_toggle_ref.current?.contains(target) ?? false;

        if (!clicked_inside_ratio_panel && !clicked_ratio_toggle) {
          setShowMobileRatio(false);
        }
      }

      if (show_mobile_zoom) {
        const clicked_inside_zoom_panel = crop_zoom_panel_ref.current?.contains(target) ?? false;
        const clicked_zoom_toggle = crop_zoom_toggle_ref.current?.contains(target) ?? false;

        if (!clicked_inside_zoom_panel && !clicked_zoom_toggle) {
          setShowMobileZoom(false);
        }
      }
    };

    document.addEventListener('mousedown', handle_click_outside_crop_panels);

    return () => {
      document.removeEventListener('mousedown', handle_click_outside_crop_panels);
    };
  }, [
    setShowCropGallery,
    setShowMobileRatio,
    setShowMobileZoom,
    show_crop_gallery,
    show_mobile_ratio,
    show_mobile_zoom,
  ]);

  useEffect(() => {
    const handle_before_unload = (event: BeforeUnloadEvent) => {
      if (allow_unload_ref.current) return;
      if (!has_unsaved_changes) return;

      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handle_before_unload);

    return () => {
      window.removeEventListener('beforeunload', handle_before_unload);
    };
  }, [has_unsaved_changes]);

  useEffect(() => {
    const handle_link_click = (event: MouseEvent) => {
      if (!has_unsaved_changes || show_close_confirm) return;
      if (event.defaultPrevented) return;
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const link = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!link) return;

      const href = link.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
      if (link.target === '_blank' || link.hasAttribute('download')) return;

      const next_url = new URL(href, window.location.href);
      if (next_url.href === window.location.href) return;

      event.preventDefault();
      pending_navigation_ref.current =
        next_url.origin === window.location.origin
          ? `${next_url.pathname}${next_url.search}${next_url.hash}`
          : next_url.href;
      setShowCloseConfirm(true);
    };

    document.addEventListener('click', handle_link_click, true);

    return () => {
      document.removeEventListener('click', handle_link_click, true);
    };
  }, [has_unsaved_changes, setShowCloseConfirm, show_close_confirm]);

  const add_photos = async (new_files: File[]) => {
    if (new_files.length === 0) return;

    const wrong_file = new_files.find(
      (file) => !isAllowedImageFile(file) || file.size > MAX_FILE_SIZE,
    );

    if (wrong_file) {
      setValidationMessage(dictionary.invalidPhotoMessage.value);
      return;
    }

    if (photos.length + new_files.length > MAX_FILES_COUNT) {
      setValidationMessage(dictionary.maxPhotosMessage.value);
      return;
    }

    if (!accountId || is_uploading) return;
    const operation = ++operation_ref.current;
    setIsUploading(true);

    const controller = new AbortController();
    upload_abort_ref.current = controller;
    try {
      const uploaded_images = await uploadPostImages(new_files, controller.signal);
      if (operation !== operation_ref.current) return;
      const mapped = new_files.map((file, index) => {
        const uploaded = uploaded_images[index];
        const preview_url =
          uploaded && typeof uploaded.url === 'string' && uploaded.url.length > 0
            ? uploaded.url
            : URL.createObjectURL(file);

        return {
          id: crypto.randomUUID(),
          name: file.name,
          type: file.type,
          size: file.size,
          width: uploaded?.width,
          height: uploaded?.height,
          upload_id: uploaded?.uploadId ?? null,
          preview_url,
          revokable: preview_url.startsWith('blob:'),
        };
      });

      const has_missed_upload_id = mapped.some((item) => item.upload_id === null);
      if (has_missed_upload_id) {
        setValidationMessage(dictionary.uploadFailedMessage.value);
        mapped.forEach((item) => {
          if (item.revokable) URL.revokeObjectURL(item.preview_url);
        });
        return;
      }

      setPhotos((prev) => [...prev, ...mapped]);
      setActivePhotoId(active_photo_id ?? mapped[0]?.id ?? null);
      setStep('publish');
    } catch (error) {
      if (operation === operation_ref.current)
        setValidationMessage(
          getCreatePostErrorMessage(error, dictionary.invalidPhotoMessage.value),
        );
    } finally {
      if (upload_abort_ref.current === controller) upload_abort_ref.current = null;
      if (operation === operation_ref.current) setIsUploading(false);
    }
  };

  const handle_file_select = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    void add_photos(files);
    event.target.value = '';
  };

  const handle_open_picker = () => {
    file_input_ref.current?.click();
  };

  const handle_back = () => {
    if (step === 'crop') {
      setStep(photos.length ? 'publish' : 'upload');
      return;
    }

    const current_index = steps.indexOf(step);
    const prev_step = steps[Math.max(0, current_index - 1)];
    setStep(prev_step);
  };

  const handle_next = () => {
    const current_index = steps.indexOf(step);
    const next_step = steps[Math.min(steps.length - 1, current_index + 1)];
    setStep(next_step);
  };

  const navigate_after_close = () => {
    const raw_target = pending_navigation_ref.current ?? getLocalizedUrl('/', locale);
    pending_navigation_ref.current = null;
    allow_unload_ref.current = true;
    const normalized = new URL(raw_target, window.location.href);

    if (normalized.origin === window.location.origin) {
      router.push(`${normalized.pathname}${normalized.search}${normalized.hash}`);
      return;
    }

    window.location.assign(normalized.href);
  };

  const save_draft = async () => {
    if (!draftKey || is_uploading || is_publishing) return;
    const operation = ++operation_ref.current;
    setIsUploading(true);
    try {
      const draft_photos = await toDraftPhotos(photos);
      if (operation !== operation_ref.current) return;
      const draft: CreateDraft = {
        step,
        aspect_ratio,
        zoom,
        filter_id,
        description,
        location,
        photos: draft_photos,
      };
      // Keep local text even when the network or server renewal fails.
      saveDraft(draftKey, draft);
      setHasDraft(true);
      const ids = draft_photos.flatMap((photo) => (photo.upload_id ? [photo.upload_id] : []));
      const result = await savePostImageDraft(ids);
      if (operation !== operation_ref.current) return;
      const available = new Map(result.images.map((image) => [image.uploadId, image]));
      draft.photos = draft_photos
        .filter((photo) => photo.upload_id && available.has(photo.upload_id))
        .map((photo) => ({
          ...photo,
          preview_url: available.get(photo.upload_id!)!.url,
          width: available.get(photo.upload_id!)!.width,
          height: available.get(photo.upload_id!)!.height,
        }));
      if (!draft.photos.length) draft.step = 'upload';
      saveDraft(draftKey, draft);
      setShowCloseConfirm(false);
      if (draft.photos.length !== draft_photos.length) {
        setPhotos(toPhotoItems(draft));
        setActivePhotoId(draft.photos[0]?.id ?? null);
        setStep(draft.step);
        setValidationMessage(dictionary.draftPhotosExpiredMessage.value);
        return;
      }
      navigate_after_close();
    } catch {
      if (operation === operation_ref.current)
        setValidationMessage(dictionary.draftSaveFailedMessage.value);
    } finally {
      if (operation === operation_ref.current) setIsUploading(false);
    }
  };

  const open_draft = useCallback(async () => {
    if (!draftKey) return;
    const stored = readDraft(draftKey);
    const parsed_draft = stored ?? readDraft(DRAFT_STORAGE_KEY);
    if (!parsed_draft) {
      setHasDraft(false);
      return;
    }
    const legacyDraft = stored ? null : JSON.stringify(parsed_draft);
    if (stored) setDescription(stored.description);
    const operation = ++operation_ref.current;
    setIsUploading(true);
    try {
      const ids = parsed_draft.photos.flatMap((photo) =>
        photo.upload_id &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          photo.upload_id,
        )
          ? [photo.upload_id]
          : [],
      );
      const result = await getPostImageDraft(ids);
      if (operation !== operation_ref.current) return;
      // A legacy global draft is adopted only when all its photos prove current ownership.
      if (!stored && (!ids.length || result.images.length !== parsed_draft.photos.length)) {
        setHasDraft(false);
        return;
      }
      const available = new Map(result.images.map((image) => [image.uploadId, image]));
      const previousCount = parsed_draft.photos.length;
      parsed_draft.photos = parsed_draft.photos
        .filter((photo) => photo.upload_id && available.has(photo.upload_id))
        .map((photo) => ({
          ...photo,
          preview_url: available.get(photo.upload_id!)!.url,
          width: available.get(photo.upload_id!)!.width,
          height: available.get(photo.upload_id!)!.height,
        }));
      if (!parsed_draft.photos.length) parsed_draft.step = 'upload';
      saveDraft(draftKey, parsed_draft);
      if (legacyDraft && JSON.stringify(readDraft(DRAFT_STORAGE_KEY)) === legacyDraft) {
        clearDraft(DRAFT_STORAGE_KEY);
      }
      setStep(parsed_draft.step);
      setAspectRatio(parsed_draft.aspect_ratio);
      setZoom(parsed_draft.zoom);
      setFilterId(parsed_draft.filter_id);
      setDescription(parsed_draft.description);
      setLocation(parsed_draft.location ?? '');
      setPhotos(toPhotoItems(parsed_draft));
      setHasDraft(true);
      setActivePhotoId(parsed_draft.photos[0]?.id ?? null);
      setShowCloseConfirm(false);
      pending_navigation_ref.current = null;
      if (previousCount !== parsed_draft.photos.length)
        setValidationMessage(dictionary.draftPhotosExpiredMessage.value);
    } catch {
      if (operation === operation_ref.current) {
        setHasDraft(true);
        setValidationMessage(dictionary.draftLoadFailedMessage.value);
      }
    } finally {
      if (operation === operation_ref.current) setIsUploading(false);
    }
  }, [
    draftKey,
    dictionary.draftLoadFailedMessage.value,
    dictionary.draftPhotosExpiredMessage.value,
    setActivePhotoId,
    setAspectRatio,
    setDescription,
    setFilterId,
    setLocation,
    setHasDraft,
    setIsUploading,
    setPhotos,
    setShowCloseConfirm,
    setStep,
    setValidationMessage,
    setZoom,
  ]);

  useEffect(() => {
    if (!accountId || is_draft_bootstrapped_ref.current === accountId) return;
    is_draft_bootstrapped_ref.current = accountId;
    void open_draft();
  }, [accountId, open_draft]);

  const publish_post = async () => {
    if (is_uploading || is_publishing) return;
    const operation = ++operation_ref.current;
    const upload_ids = photos
      .map((photo) => photo.upload_id)
      .filter((upload_id): upload_id is string => Boolean(upload_id));

    if (upload_ids.length === 0 || upload_ids.length !== photos.length) {
      setValidationMessage(dictionary.noPhotosBeforePublishingMessage.value);
      return;
    }
    if (description.trim().length === 0) {
      setValidationMessage(dictionary.descriptionRequiredMessage.value);
      return;
    }

    setIsPublishing(true);
    const controller = new AbortController();
    upload_abort_ref.current = controller;
    try {
      const key = JSON.stringify([
        accountId,
        upload_ids,
        aspect_ratio,
        zoom,
        filter_id,
        description.trim(),
        location.trim(),
      ]);
      if (prepared_post_ref.current?.key !== key) {
        const previous = prepared_post_ref.current;
        prepared_post_ref.current = { key, ids: [] };
        if (previous) await Promise.allSettled(previous.ids.map(deletePostImage));
      }
      const prepared = prepared_post_ref.current!;
      for (let index = prepared.ids.length; index < upload_ids.length; index++) {
        controller.signal.throwIfAborted();
        const image = await renderPostPhoto(
          upload_ids[index],
          { aspectRatio: aspect_ratio, zoom, filterId: filter_id },
          controller.signal,
        );
        prepared.ids.push(image.uploadId);
      }
      controller.signal.throwIfAborted();
      await createPost({
        description: description.trim(),
        location: location.trim(),
        childrenMetadata: prepared.ids.map((uploadId) => ({ uploadId })),
      });

      if (operation !== operation_ref.current) return;

      prepared_post_ref.current = null;
      void queryClient.invalidateQueries({ queryKey: ['home-posts'], refetchType: 'all' });
      void queryClient.invalidateQueries({ queryKey: ['profile-posts', me?.profileId] });
      release_revokable_photos(photos_ref.current);
      if (draftKey) clearDraft(draftKey);
      resetFlow();
      pending_navigation_ref.current = null;
      allow_unload_ref.current = true;
      router.push(getLocalizedUrl('/', locale));
      router.refresh();
    } catch (error) {
      if (operation === operation_ref.current)
        setValidationMessage(
          getCreatePostErrorMessage(error, dictionary.publishFailedMessage.value),
        );
    } finally {
      if (upload_abort_ref.current === controller) upload_abort_ref.current = null;
      if (operation === operation_ref.current) setIsPublishing(false);
    }
  };

  const remove_photo = async (photo_id: string) => {
    if (is_uploading || is_publishing) return;
    const photo_to_remove = photos.find((photo) => photo.id === photo_id);
    if (!photo_to_remove) return;
    const operation = ++operation_ref.current;
    setIsUploading(true);
    try {
      if (photo_to_remove.upload_id) {
        try {
          await deletePostImage(photo_to_remove.upload_id);
        } catch (error) {
          if ((error as ApiError).status !== 404) throw error;
        }
      }
      if (operation !== operation_ref.current) return;
      const next_photos = photos.filter((photo) => photo.id !== photo_id);
      setPhotos(next_photos);
      if (photo_to_remove.revokable) URL.revokeObjectURL(photo_to_remove.preview_url);
      if (next_photos.length === 0) {
        if (draftKey) clearDraft(draftKey);
        setHasDraft(false);
        setActivePhotoId(null);
        setShowCropGallery(false);
        setStep('upload');
      } else if (active_photo_id === photo_id) {
        const removed_index = photos.findIndex((photo) => photo.id === photo_id);
        const next_index = Math.min(removed_index, next_photos.length - 1);
        setActivePhotoId(next_photos[next_index]?.id ?? next_photos[0]?.id ?? null);
      }
    } catch {
      if (operation === operation_ref.current)
        setValidationMessage(dictionary.uploadFailedMessage.value);
    } finally {
      if (operation === operation_ref.current) setIsUploading(false);
    }
  };

  const can_go_next = photos.length > 0 && step !== 'publish' && !is_uploading && !is_publishing;
  const can_publish =
    photos.length > 0 && description.trim().length > 0 && !is_uploading && !is_publishing;
  const active_photo_index = Math.max(
    0,
    photos.findIndex((photo) => photo.id === active_photo_id),
  );

  const go_to_photo = (index: number) => {
    if (photos.length === 0) return;
    const safe_index = (index + photos.length) % photos.length;
    setActivePhotoId(photos[safe_index]?.id ?? null);
  };

  if (!accountId || account_id !== accountId) return null;

  return (
    <section
      className={styles.page}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          pending_navigation_ref.current = getLocalizedUrl('/', locale);
          setShowCloseConfirm(true);
        }
      }}
    >
      <input
        ref={file_input_ref}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        multiple
        hidden
        onChange={handle_file_select}
      />

      <article
        inert={is_uploading || is_publishing}
        aria-busy={is_uploading || is_publishing}
        className={clsx(
          styles.modal,
          (step === 'upload' || step === 'publish') && styles.modal_composer,
          step === 'crop' && styles.modal_crop_mobile,
          step === 'filters' && styles.modal_filters,
        )}
      >
        <CreatePostHeader
          canGoNext={can_go_next}
          canPublish={can_publish}
          isPublishing={is_publishing}
          isUploading={is_uploading}
          onBack={handle_back}
          onClose={() => {
            pending_navigation_ref.current = getLocalizedUrl('/', locale);
            setShowCloseConfirm(true);
          }}
          onNext={handle_next}
          onPublish={() => void publish_post()}
          step={step === 'publish' ? 'upload' : step}
        />

        {(step === 'upload' || step === 'publish') && (
          <div className={styles.composer}>
            <CreatePostPublishPanel
              description={description}
              isLocationLoading={is_location_loading}
              isLocationError={is_location_error}
              location={location}
              locationSuggestions={location_suggestions}
              locationWrapRef={location_wrap_ref}
              profileAvatar={profile_avatar}
              profileUsername={profile?.userName ?? ''}
              setDescription={setDescription}
              setLocation={setLocation}
              setShowLocationSuggestions={setShowLocationSuggestions}
              showLocationSuggestions={show_location_suggestions}
              styles={styles}
            >
              <button type="button" className={styles.composer_picker} onClick={handle_open_picker}>
                <Icon iconId="image-outline" width="32" height="32" />
                <span>{is_uploading ? dictionary.uploading : dictionary.selectFromComputer}</span>
              </button>
              <div className={styles.composer_photos}>
                {photos.map((photo) => (
                  <div key={photo.id} className={styles.composer_photo}>
                    <button
                      type="button"
                      className={styles.composer_edit}
                      onClick={() => {
                        setActivePhotoId(photo.id);
                        setStep('crop');
                      }}
                      aria-label={`${dictionary.cropping.value}: ${photo.name}`}
                    >
                      <Image
                        unoptimized
                        src={photo.preview_url}
                        alt={photo.name}
                        width={80}
                        height={80}
                      />
                    </button>
                    <button
                      type="button"
                      className={styles.composer_remove}
                      onClick={() => void remove_photo(photo.id)}
                      aria-label={`${dictionary.removePhoto.value}: ${photo.name}`}
                    >
                      <Icon iconId="close-outline" width="16" height="16" />
                    </button>
                  </div>
                ))}
                {photos.length > 0 && (
                  <button
                    type="button"
                    className={styles.composer_add}
                    onClick={handle_open_picker}
                    disabled={photos.length >= MAX_FILES_COUNT}
                    aria-label={dictionary.addPhoto.value}
                  >
                    +
                  </button>
                )}
              </div>
            </CreatePostPublishPanel>
            <div className={styles.composer_footer}>
              <Button
                variant="text"
                onClick={() => {
                  if (photos.length || description.trim() || location.trim()) {
                    setDraftReplacementAccount(accountId);
                  } else {
                    open_draft();
                  }
                }}
                disabled={!has_draft}
              >
                {dictionary.openDraft}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  pending_navigation_ref.current = getLocalizedUrl('/', locale);
                  setShowCloseConfirm(true);
                }}
              >
                {dictionary.close}
              </Button>
              <Button variant="primary" disabled={!can_publish} onClick={() => void publish_post()}>
                {is_publishing ? dictionary.publishing : dictionary.publish}
              </Button>
            </div>
          </div>
        )}

        {(step === 'crop' || step === 'filters') && active_photo && (
          <CreatePostEditorContent
            activeFilter={active_filter}
            activePhoto={active_photo}
            activePhotoIndex={active_photo_index}
            aspectRatio={aspect_ratio}
            cropRatioPanelRef={crop_ratio_panel_ref}
            cropRatioToggleRef={crop_ratio_toggle_ref}
            cropGalleryToggleRef={crop_gallery_toggle_ref}
            cropGalleryWrapRef={crop_gallery_wrap_ref}
            cropZoomPanelRef={crop_zoom_panel_ref}
            cropZoomToggleRef={crop_zoom_toggle_ref}
            cropRatio={crop_ratio}
            description={description}
            filterId={filter_id}
            goToPhoto={go_to_photo}
            isLocationLoading={is_location_loading}
            isLocationError={is_location_error}
            isUploading={is_uploading}
            location={location}
            locationSuggestions={location_suggestions}
            locationWrapRef={location_wrap_ref}
            onOpenPicker={handle_open_picker}
            onRemovePhoto={(photoId) => void remove_photo(photoId)}
            onSelectPhoto={setActivePhotoId}
            profileAvatar={profile_avatar}
            profileUsername={profile?.userName ?? ''}
            photos={photos}
            setAspectRatio={setAspectRatio}
            setCropGalleryPage={setCropGalleryPage}
            setDescription={setDescription}
            setFilterId={setFilterId}
            setLocation={setLocation}
            setShowCropGallery={setShowCropGallery}
            setShowLocationSuggestions={setShowLocationSuggestions}
            setShowMobileRatio={setShowMobileRatio}
            setShowMobileZoom={setShowMobileZoom}
            showCropGallery={show_crop_gallery}
            showLocationSuggestions={show_location_suggestions}
            showMobileRatio={show_mobile_ratio}
            showMobileZoom={show_mobile_zoom}
            step={step}
            zoom={zoom}
            setZoom={setZoom}
          />
        )}
      </article>

      {draftReplacementAccount === accountId && (
        <div className={styles.dialog_overlay}>
          <div
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="replace_draft_title"
          >
            <h2 id="replace_draft_title">{dictionary.openDraft}</h2>
            <p>{dictionary.replaceDraftConfirmation}</p>
            <div className={styles.dialog_actions}>
              <Button
                variant="outline"
                disabled={is_uploading || is_publishing}
                onClick={() => setDraftReplacementAccount(null)}
              >
                {dictionary.continueEditing}
              </Button>
              <Button
                variant="primary"
                disabled={is_uploading || is_publishing}
                onClick={() => {
                  setDraftReplacementAccount(null);
                  if (accountId === draftReplacementAccount) open_draft();
                }}
              >
                {dictionary.openDraft}
              </Button>
            </div>
          </div>
        </div>
      )}

      <CreatePostDialogs
        onContinueEditing={() => {
          pending_navigation_ref.current = null;
          setShowCloseConfirm(false);
        }}
        onDiscardChanges={() => {
          release_revokable_photos(photos_ref.current);
          if (draftKey) clearDraft(draftKey);
          resetFlow();
          setShowCloseConfirm(false);
          navigate_after_close();
        }}
        onCloseValidation={() => setValidationMessage(null)}
        isBusy={is_uploading || is_publishing}
        onSaveDraft={() => void save_draft()}
        showCloseConfirm={show_close_confirm}
        validationMessage={validation_message}
      />
    </section>
  );
}
