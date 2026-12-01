import type { Dispatch, SetStateAction } from 'react';
import { showAlert } from '@/shared/ui/Alert';
import type { DateOfBirthValidationResult } from './useDateOfBirthValidation';
import { useProfileUpdateMutation } from './useProfileUpdateMutation';
import type { CityValue, CountryValue } from './locationOptions';

type UseGeneralInfoSaveParams = {
  onSaved: () => Promise<boolean>;
  onUnauthorized: () => void;
  isCurrentAccount: () => boolean;
  setDateOfBirthAgeError: Dispatch<SetStateAction<string | null>>;
  messages: {
    success: string;
    dateOfBirthFormatError: string;
    dateOfBirthUnder13Error: string;
    errorServerUnavailable: string;
    invalid: string;
    usernameUnavailable: string;
    refreshError: string;
  };
  values: {
    dateOfBirthValidation: DateOfBirthValidationResult;
    selectedCountryValue: CountryValue | null;
    selectedCityValue: CityValue | null;
    userName: string;
    firstName: string;
    lastName: string;
    aboutMe: string;
    region?: string;
  };
};

export const useGeneralInfoSave = ({
  onSaved,
  onUnauthorized,
  isCurrentAccount,
  setDateOfBirthAgeError,
  messages,
  values,
}: UseGeneralInfoSaveParams) => {
  const updateMutation = useProfileUpdateMutation({
    onSaved,
    onUnauthorized,
    isCurrentAccount,
    successMessage: messages.success,
    errorMessage: messages.errorServerUnavailable,
    invalidMessage: messages.invalid,
    usernameUnavailable: messages.usernameUnavailable,
    refreshError: messages.refreshError,
  });

  const onSave = () => {
    if (values.dateOfBirthValidation.status === 'invalid_format') {
      showAlert(messages.dateOfBirthFormatError, 'error');
      return;
    }

    if (values.dateOfBirthValidation.status === 'under_13') {
      showAlert(messages.dateOfBirthUnder13Error, 'error');
      setDateOfBirthAgeError(messages.dateOfBirthUnder13Error);
      return;
    }

    updateMutation.mutate({
      userName: values.userName.trim(),
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      city: values.selectedCityValue,
      country: values.selectedCountryValue,
      region: values.region ?? '',
      dateOfBirth: values.dateOfBirthValidation.parsedDateIso?.slice(0, 10) ?? null,
      aboutMe: values.aboutMe.trim(),
    });
  };

  return {
    onSave,
    isUpdatePending: updateMutation.isPending,
    updateError: updateMutation.error,
  };
};
