'use client';

import Link from 'next/link';
import { getLocalizedUrl } from 'intlayer';
import { useLocale } from 'next-intlayer';
import { Button } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';
import { Icon } from '@/shared/ui/Icon';
import { Select } from '@/shared/ui/Select/Select';
import { Textarea } from '@/shared/ui/Textarea';
import { useDictionary } from 'next-intlayer';
import { useMe } from '@/features/auth/model/useMe';
import type { MeResponse } from '@/entities/user/api/me';
import profileGateContent from '@/entities/user/profile-unavailable.content';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import generalInformationContent from '../general-information.content';
import { type CityValue, type CountryValue, type DictionaryText } from '../model/locationOptions';
import { useGeneralInformationController } from '../model/useGeneralInformationController';
import { AvatarUploadModal } from './avatar/AvatarUploadModal';
import { AvatarSection } from './avatar/AvatarSection';
import { DateOfBirthField } from './date-of-birth/DateOfBirthField';
import styles from './MyProfileSettingsPage.module.scss';

const toText = (value: DictionaryText): string => (typeof value === 'string' ? value : value.value);

export function MyProfileSettingsPage() {
  const { data: me, isError } = useMe();
  const text = useDictionary(profileGateContent);
  if (!me && isError) return <ProfileLoadError />;
  if (me === undefined) return <p role="status">{text.loading}</p>;
  if (!me)
    return (
      <section>
        <h1>{text.signInRequired}</h1>
        <Button href="/sign-in">{text.signIn}</Button>
      </section>
    );
  return <GeneralInformationForm key={me.userId} user={me} authError={isError} />;
}

function GeneralInformationForm({ user, authError }: { user: MeResponse; authError: boolean }) {
  const content = useDictionary(generalInformationContent);
  const { locale } = useLocale();
  const controller = useGeneralInformationController(content, user);
  const privacyPolicyHref = getLocalizedUrl('/privacy-policy', locale);
  const dateOfBirthError = controller.dateOfBirthAgeError ? (
    <>
      {controller.dateOfBirthAgeError}{' '}
      <Link
        className={styles.privacy_policy_link}
        href={privacyPolicyHref}
        target="_blank"
        rel="noopener noreferrer"
      >
        {controller.privacyPolicyLinkLabel}
      </Link>
    </>
  ) : (
    (controller.dateOfBirthFormatError ?? controller.fieldErrors.dateOfBirth)
  );

  if (authError) return <ProfileLoadError />;
  if (controller.myProfileQuery.isError) return <p role="alert">{content.profileLoadError}</p>;
  if (controller.myProfileQuery.isPending) return <p role="status">{content.profileLoading}</p>;

  return (
    <>
      <div className={styles.content_layout}>
        <AvatarSection
          {...controller.avatar}
          selectPhotoText={toText(content.selectProfilePhoto)}
        />

        <div className={styles.form_grid}>
          <header className={styles.form_heading}>
            <h1>{content.personalDataTitle}</h1>
            <p>{content.personalDataIntro}</p>
          </header>
          <Input
            label={toText(content.usernameLabel)}
            dir={locale === 'he' ? 'rtl' : 'ltr'}
            leftIcon={<Icon iconId="person-outline" width="18" height="18" />}
            value={controller.userNameValue}
            disabled={controller.isUpdatePending}
            error={controller.fieldErrors.userName}
            onChange={controller.formState.setUserName}
            placeholder={toText(content.usernameValue)}
          />
          <div className={styles.names_row}>
            <Input
              label={toText(content.firstNameLabel)}
              dir={locale === 'he' ? 'rtl' : 'ltr'}
              leftIcon={<Icon iconId="person-outline" width="18" height="18" />}
              value={controller.firstNameValue}
              disabled={controller.isUpdatePending}
              error={controller.fieldErrors.firstName}
              onChange={controller.formState.setFirstName}
              placeholder={toText(content.firstNamePlaceholder)}
            />
            <Input
              label={toText(content.lastNameLabel)}
              dir={locale === 'he' ? 'rtl' : 'ltr'}
              leftIcon={<Icon iconId="person-outline" width="18" height="18" />}
              value={controller.lastNameValue}
              disabled={controller.isUpdatePending}
              error={controller.fieldErrors.lastName}
              onChange={controller.formState.setLastName}
              placeholder={toText(content.lastNamePlaceholder)}
            />
          </div>
          <DateOfBirthField
            label={toText(content.dateOfBirthLabel)}
            value={controller.dateOfBirthValue}
            onChange={controller.formState.setDateOfBirth}
            placeholder={toText(content.dateOfBirthPlaceholder)}
            error={dateOfBirthError}
            disabled={controller.isUpdatePending}
          />

          <div className={styles.selects_row}>
            <div
              className={styles.location_field}
              role="group"
              aria-label={toText(content.countryLabel)}
              aria-describedby={controller.fieldErrors.country ? 'country_error' : undefined}
            >
              <span className={styles.location_icon} aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <ellipse cx="12" cy="12" rx="4" ry="9" />
                  <path d="M3 12h18" />
                </svg>
              </span>
              <Select<CountryValue | ''>
                className={styles.select_field}
                label={toText(content.countryLabel)}
                placeholder={toText(content.countryPlaceholder)}
                options={[
                  { value: '', title: toText(content.countryPlaceholder) },
                  ...controller.country_options,
                ]}
                value={controller.selectedCountryValue}
                onChange={(value) => controller.formState.onCountryChange(value || null)}
                disabled={controller.isUpdatePending}
              />
              {controller.fieldErrors.country && (
                <p id="country_error" className={styles.field_error} role="alert">
                  {controller.fieldErrors.country}
                </p>
              )}
            </div>
            <div
              className={styles.location_field}
              role="group"
              aria-label={toText(content.cityLabel)}
              aria-describedby={controller.fieldErrors.city ? 'city_error' : undefined}
            >
              <span className={styles.location_icon} aria-hidden="true">
                <Icon iconId="pin-outline" width="18" height="18" />
              </span>
              <Select<CityValue | ''>
                className={styles.select_field}
                label={toText(content.cityLabel)}
                placeholder={
                  controller.selectedCountryValue
                    ? toText(content.cityPlaceholder)
                    : toText(content.cityPlaceholderSelectCountryFirst)
                }
                options={[
                  { value: '', title: toText(content.cityPlaceholder) },
                  ...controller.city_options,
                ]}
                value={controller.selectedCityValue}
                onChange={(value) => controller.formState.onCityChange(value || null)}
                disabled={controller.isUpdatePending || !controller.selectedCountryValue}
              />
              {controller.fieldErrors.city && (
                <p id="city_error" className={styles.field_error} role="alert">
                  {controller.fieldErrors.city}
                </p>
              )}
            </div>
          </div>

          <Textarea
            id="about_me"
            label={toText(content.aboutMeLabel)}
            placeholder={toText(content.aboutMePlaceholder)}
            rows={3}
            value={controller.aboutMeValue}
            onChange={(event) => controller.formState.setAboutMe(event.target.value)}
            maxLength={200}
            disabled={controller.isUpdatePending}
            error={Boolean(controller.fieldErrors.aboutMe)}
            errorMessage={controller.fieldErrors.aboutMe}
          />
        </div>
      </div>

      <AvatarUploadModal
        isOpen={controller.avatar.isAvatarModalOpen}
        title={toText(content.avatarAddModalTitle)}
        saveButtonText={toText(content.avatarSaveButton)}
        closeButtonAriaLabel={toText(content.avatarModalCloseAriaLabel)}
        previewAriaLabel={toText(content.avatarModalPreviewAriaLabel)}
        modalPreviewUrl={controller.avatar.modalPreviewUrl}
        avatarModalError={controller.avatar.avatarModalError}
        isAvatarUploadPending={controller.avatar.isAvatarUploadPending}
        onCloseAvatarModal={controller.avatar.onCloseAvatarModal}
        pendingFile={controller.avatar.pendingAvatarFile}
        onSaveAvatar={controller.avatar.onSaveAvatar}
        onCropError={controller.avatar.onCropError}
      />

      <div className={styles.actions_row}>
        <Button
          type="button"
          className={styles.save_button}
          onClick={controller.onSave}
          disabled={
            controller.isUpdatePending ||
            controller.myProfileQuery.isPending ||
            controller.isSaveDisabledByValidation
          }
        >
          <Icon iconId="checkmark-outline" width="20" height="20" />
          {toText(content.saveChanges)}
        </Button>
      </div>
    </>
  );
}
