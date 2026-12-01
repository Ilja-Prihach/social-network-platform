import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { MeResponse } from '@/entities/user/api/me';
import { isApiError } from '@/shared/api/types';
import { getProfileFieldErrors } from './profileUpdateError';
import { getMyProfile } from '@/entities/profile';
import type { MyProfile } from '@/entities/profile';
import type { ApiError } from '@/shared/api/types';
import { buildLocationOptions, type DictionaryText } from './locationOptions';
import { useGeneralInfoFormState } from './useGeneralInfoFormState';
import { useGeneralInfoDerivedValues } from './useGeneralInfoDerivedValues';
import { useGeneralInfoSave } from './useGeneralInfoSave';
import { useProfileAvatarController } from './useProfileAvatarController';

const toText = (value: DictionaryText): string => (typeof value === 'string' ? value : value.value);

export const useGeneralInformationController = (
  content: Record<string, DictionaryText>,
  user: Pick<MeResponse, 'userId' | 'profileId'>,
) => {
  const myProfileQueryKey = ['my-profile-settings', user.userId] as const;
  const queryClient = useQueryClient();
  const formState = useGeneralInfoFormState();
  const sameAccount = () =>
    queryClient.getQueryData<MeResponse | null>(['me'])?.userId === user.userId;

  const { countryOptions: country_options, cityOptionsByCountry: city_options_by_country } =
    useMemo(() => buildLocationOptions(content), [content]);

  const onUnauthorized = () => {
    if (sameAccount()) queryClient.setQueryData(['me'], null);
  };

  const myProfileQuery = useQuery<MyProfile, ApiError>({
    queryKey: myProfileQueryKey,
    queryFn: async () => {
      try {
        const profile = await getMyProfile();
        if (profile.id !== user.profileId) {
          if (sameAccount()) void queryClient.invalidateQueries({ queryKey: ['me'], exact: true });
          throw { status: 409, data: null };
        }
        return profile;
      } catch (error) {
        if (isApiError(error) && error.status === 401) onUnauthorized();
        throw error;
      }
    },
    retry: false,
  });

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

  const invalidateProfileQueries = async () => {
    await queryClient.invalidateQueries(
      { queryKey: myProfileQueryKey, exact: true },
      { throwOnError: true },
    );
  };
  const onSaved = async () => {
    if (!sameAccount()) return false;
    await Promise.all([
      invalidateProfileQueries(),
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

  const avatarController = useProfileAvatarController({
    profileAvatars: profileData?.avatars,
    userId: undefined,
    invalidateProfileQueries,
    texts: {
      uploadSuccess: toText(content.avatarUpdatedSuccess),
      deleteSuccess: toText(content.avatarDeletedSuccess),
      deleteFailed: toText(content.avatarDeleteFailed),
      uploadFormatError: toText(content.avatarUploadFormatError),
      uploadSizeError: toText(content.avatarUploadSizeError),
      deleteModalTitle: toText(content.avatarDeleteModalTitle),
      deleteModalDescription: toText(content.avatarDeleteModalDescription),
      deleteModalYes: toText(content.avatarDeleteModalYes),
      deleteModalNo: toText(content.avatarDeleteModalNo),
    },
  });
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

  return {
    formState,
    fieldErrors: getProfileFieldErrors(
      updateError,
      toText(content.profileFieldInvalid),
      toText(content.profileUsernameUnavailable),
    ),
    avatarController,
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
