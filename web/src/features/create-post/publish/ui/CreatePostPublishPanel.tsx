import Image from 'next/image';
import type { LocationSuggestion } from '@/features/create-post';
import type { CreatePostStyles } from '@/features/create-post/model/uiTypes';
import { Icon } from '@/shared/ui/Icon';
import type { ReactNode, RefObject } from 'react';
import { useDictionary } from 'next-intlayer';
import createPostFlowContent from '@/features/create-post/model/create-post-flow.content';

type Props = {
  children?: ReactNode;
  description: string;
  isLocationLoading: boolean;
  isLocationError: boolean;
  location: string;
  locationSuggestions: LocationSuggestion[];
  locationWrapRef: RefObject<HTMLDivElement | null>;
  profileAvatar?: string;
  profileUsername: string;
  setDescription: (value: string) => void;
  setLocation: (value: string) => void;
  setShowLocationSuggestions: (value: boolean) => void;
  showLocationSuggestions: boolean;
  styles: CreatePostStyles;
};

export function CreatePostPublishPanel({
  children,
  description,
  isLocationLoading,
  isLocationError,
  location,
  locationSuggestions,
  locationWrapRef,
  profileAvatar,
  profileUsername,
  setDescription,
  setLocation,
  setShowLocationSuggestions,
  showLocationSuggestions,
  styles,
}: Props) {
  const dictionary = useDictionary(createPostFlowContent);

  return (
    <div className={styles.publish_panel}>
      <div className={styles.publish_profile}>
        <span className={styles.publish_avatar}>
          {profileAvatar ? (
            <Image
              unoptimized
              width={36}
              height={36}
              src={profileAvatar}
              alt={`${profileUsername} ${dictionary.avatar.value}`}
            />
          ) : (
            <Icon iconId="person-outline" width="24" height="24" />
          )}
        </span>
        <span className={styles.publish_username}>{profileUsername}</span>
      </div>

      <label className={styles.publish_label} htmlFor="publish_description">
        {dictionary.addPublicationDescriptions}
      </label>
      <div className={styles.publish_textarea_wrap}>
        <textarea
          id="publish_description"
          className={styles.publish_textarea}
          placeholder={dictionary.descriptionPlaceholder.value}
          maxLength={500}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <span className={styles.publish_counter}>{description.length}/500</span>
      </div>

      {children}

      <div className={styles.publish_location_block} ref={locationWrapRef}>
        <label className={styles.publish_label} htmlFor="publish_location">
          {dictionary.addLocation}
        </label>
        <div className={styles.publish_location_input_wrap}>
          <input
            id="publish_location"
            className={styles.publish_location_input}
            value={location}
            aria-describedby={showLocationSuggestions ? 'publish_location_status' : undefined}
            placeholder={dictionary.locationPlaceholder.value}
            onFocus={() => setShowLocationSuggestions(true)}
            onChange={(event) => {
              setLocation(event.target.value);
              setShowLocationSuggestions(true);
            }}
          />
          <button
            type="button"
            className={styles.publish_location_pin}
            aria-label={dictionary.pickLocation.value}
            onClick={() => {
              locationWrapRef.current?.querySelector('input')?.focus();
              setShowLocationSuggestions(true);
            }}
          >
            <Icon iconId="pin-outline" />
          </button>
        </div>

        {showLocationSuggestions && (
          <div className={styles.publish_location_suggestions}>
            <div id="publish_location_status" role="status">
              {isLocationError && (
                <div className={styles.publish_location_empty}>
                  {dictionary.locationSearchError}
                </div>
              )}
              {isLocationLoading && (
                <div className={styles.publish_location_empty}>{dictionary.searching}</div>
              )}
            </div>

            {!isLocationLoading &&
              !isLocationError &&
              locationSuggestions.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={styles.publish_location_item}
                  onClick={() => {
                    setLocation(item.city);
                    setShowLocationSuggestions(false);
                  }}
                >
                  <span className={styles.publish_location_city}>{item.city}</span>
                  <span className={styles.publish_location_place}>{item.description}</span>
                </button>
              ))}

            {!isLocationLoading &&
              !isLocationError &&
              location.trim().length >= 2 &&
              locationSuggestions.length === 0 && (
                <div className={styles.publish_location_empty}>{dictionary.noLocationsFound}</div>
              )}
          </div>
        )}
      </div>
    </div>
  );
}
