import { useRouter } from 'next/navigation';
import type { MyProfile, ProfileAvatar } from '@/entities/profile';
import { useProfileAvatarController } from './useProfileAvatarController';
import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { MeResponse } from '@/entities/user/api/me';
import { myProfileQueryKey, useMyProfileQuery } from '@/features/profile/model/useMyProfileQuery';
import { getProfileFieldErrors } from './profileUpdateError';
import { buildLocationOptions, type DictionaryText } from './locationOptions';
import { useGeneralInfoFormState } from './useGeneralInfoFormState';
import { useGeneralInfoDerivedValues } from './useGeneralInfoDerivedValues';
import { useGeneralInfoSave } from './useGeneralInfoSave';

const toText = (value: DictionaryText): string => (typeof value === 'string' ? value : value.value);

export const useGeneralInformationController = (
  content: Record<string, DictionaryText>,
  user: Pick<MeResponse, 'userId' | 'profileId'>,
) => {
  const profileQueryKey = myProfileQueryKey(user.userId);
  const queryClient = useQueryClient();
  const router = useRouter();
  const formState = useGeneralInfoFormState();
  const sameAccount = () =>
    queryClient.getQueryData<MeResponse | null>(['me'])?.userId === user.userId;

  const { countryOptions: country_options, cityOptionsByCountry: city_options_by_country } =
    useMemo(() => buildLocationOptions(content), [content]);

  const onUnauthorized = () => {
    if (sameAccount()) queryClient.setQueryData(['me'], null);
  };

  const myProfileQuery = useMyProfileQuery(user);

  const profileData = myProfileQuery.data;
  const dateOfBirthUnder13ErrorText = toText(content.dateOfBirthUnder13Error);
  const privacyPolicyLinkLabel = toText(content.privacyPolicyLinkLabel);
  const {
    selectedCountryValue,
    cityOptions: city_options,
    selectedCityValue,
    userNameValue,
    firstNameValue,
    lastNameValue,
    aboutMeValue,
    dateOfBirthValue,
    dateOfBirthValidation,
    dateOfBirthAgeError,
    setDateOfBirthAgeError,
    isSaveDisabledByValidation,
  } = useGeneralInfoDerivedValues({
    formState,
    profileData,
    countryOptions: country_options,
    cityOptionsByCountry: city_options_by_country,
    dateOfBirthUnder13ErrorText,
  });

  const onSaved = async () => {
    if (!sameAccount()) return false;
    await Promise.all([
      queryClient.invalidateQueries(
        { queryKey: profileQueryKey, exact: true },
        { throwOnError: true },
      ),
      queryClient.invalidateQueries({ queryKey: ['me'], exact: true }, { throwOnError: true }),
    ]);
    if (!sameAccount()) return false;
    void queryClient.invalidateQueries({
      queryKey: ['my-profile-create-post'],
      exact: true,
      refetchType: 'none',
    });
    formState.reset();
    return true;
  };

  const { onSave, isUpdatePending, updateError } = useGeneralInfoSave({
    onSaved,
    onUnauthorized,
    isCurrentAccount: sameAccount,
    setDateOfBirthAgeError,
    messages: {
      success: toText(content.profileUpdatedSuccess),
      dateOfBirthFormatError: toText(content.dateOfBirthFormatError),
      dateOfBirthUnder13Error: dateOfBirthUnder13ErrorText,
      errorServerUnavailable: toText(content.profileUpdateServerUnavailable),
      invalid: toText(content.profileFieldInvalid),
      usernameUnavailable: toText(content.profileUsernameUnavailable),
      refreshError: toText(content.profileSavedRefreshFailed),
    },
    values: {
      dateOfBirthValidation,
      selectedCountryValue,
      selectedCityValue,
      userName: userNameValue,
      firstName: firstNameValue,
      lastName: lastNameValue,
      aboutMe: aboutMeValue,
      region: profileData?.region,
    },
  });

  const onAvatarsChanged = async (avatars: ProfileAvatar[]) => {
    if (!sameAccount()) return;
    await queryClient.cancelQueries({ queryKey: profileQueryKey, exact: true });
    if (!sameAccount()) return;
    queryClient.setQueryData<MyProfile>(
      profileQueryKey,
      (profile) => profile && { ...profile, avatars },
    );
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: profileQueryKey, exact: true }),
      queryClient.invalidateQueries({ queryKey: ['home-posts'], refetchType: 'all' }),
      queryClient.invalidateQueries({
        queryKey: ['profile-posts', user.profileId],
        refetchType: 'all',
      }),
      queryClient.invalidateQueries({ queryKey: ['my-profile-create-post'], refetchType: 'none' }),
    ]);
    router.refresh();
  };
  const avatar = useProfileAvatarController({
    profileAvatars: profileData?.avatars,
    isCurrentAccount: sameAccount,
    onAvatarsChanged,
    texts: {
      uploadSuccess: toText(content.avatarUpdatedSuccess),
      deleteSuccess: toText(content.avatarDeletedSuccess),
      deleteFailed: toText(content.avatarDeleteFailed),
      uploadFormatError: toText(content.avatarUploadFormatError),
      uploadSizeError: toText(content.avatarUploadSizeError),
      uploadFailed: toText(content.profileUpdateServerUnavailable),
      cropError: toText(content.avatarCropError),
      deleteModalTitle: toText(content.avatarDeleteModalTitle),
      deleteModalDescription: toText(content.avatarDeleteModalDescription),
      deleteModalYes: toText(content.avatarDeleteModalYes),
      deleteModalNo: toText(content.avatarDeleteModalNo),
    },
  });

  return {
    avatar,
    formState,
    fieldErrors: getProfileFieldErrors(
      updateError,
      toText(content.profileFieldInvalid),
      toText(content.profileUsernameUnavailable),
    ),
    myProfileQuery,
    onSave,
    country_options,
    city_options,
    selectedCountryValue,
    selectedCityValue,
    userNameValue,
    firstNameValue,
    lastNameValue,
    dateOfBirthValue,
    aboutMeValue,
    dateOfBirthFormatError:
      dateOfBirthValidation.status === 'invalid_format'
        ? toText(content.dateOfBirthFormatError)
        : null,
    dateOfBirthAgeError,
    privacyPolicyLinkLabel,
    isSaveDisabledByValidation,
    isUpdatePending,
  };
};
