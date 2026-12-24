'use client';

import { useMe } from '@/features/auth/model/useMe';
import gateContent from '@/entities/user/profile-unavailable.content';
import { ProfileLoadError } from '@/entities/user/ui/ProfileUnavailable';
import { useDevicesSessions } from '../model/useDevicesSessions';
import {
  buildSessionsView,
  formatLastActive,
  getSessionFingerprint,
  toSessionTitle,
  type DevicesTexts,
} from '../model/lib/sessionViewModel';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { useDictionary } from 'next-intlayer';
import devicesSettingsContent from '../devices-settings.content';
import styles from './DevicesSettingsPage.module.scss';

type DictionaryText = string | { value: string };
const toText = (value: DictionaryText): string => (typeof value === 'string' ? value : value.value);

export function DevicesSettingsPage() {
  const { data: me, isError } = useMe();
  const text = useDictionary(gateContent);
  if (isError) return <ProfileLoadError />;
  if (me === undefined) return <p role="status">{text.loading}</p>;
  if (!me) return <Button href="/sign-in">{text.signIn}</Button>;
  return <DevicesList key={me.userId} userId={me.userId} />;
}

function DevicesList({ userId }: { userId: string }) {
  const content = useDictionary(devicesSettingsContent);
  const sessionTexts: DevicesTexts = {
    na: toText(content.na),
    unknown: toText(content.unknown),
    unknownBrowser: toText(content.unknownBrowser),
    unknownOs: toText(content.unknownOs),
    unknownDevice: toText(content.unknownDevice),
  };

  const {
    currentSession,
    otherSessions,
    isLoading,
    isError,
    terminateAllOtherSessions,
    terminateSession,
    isTerminatingAll,
    isTerminatingOne,
    mutationError,
  } = useDevicesSessions(userId);

  const sessions_view = buildSessionsView(currentSession, otherSessions);

  const renderIdentity = (title: string, current = false) => {
    const osStart = title.lastIndexOf(' (');
    const device = osStart >= 0 ? title.slice(0, osStart) : title;
    const os = osStart >= 0 ? title.slice(osStart + 2, -1) : '';
    return (
      <div className={styles.session_identity}>
        <span className={styles.device_icon} aria-hidden="true">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            {device.includes('Mobile') ? (
              <>
                <rect x="6" y="2" width="12" height="20" rx="2" />
                <path d="M10 19h4" />
              </>
            ) : device.includes('Desktop') ? (
              <>
                <rect x="3" y="4" width="18" height="13" rx="1" />
                <path d="M1 20h22M8 17v3m8-3v3" />
              </>
            ) : (
              <>
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M3 9h18" />
              </>
            )}
          </svg>
        </span>
        <div className={styles.identity_text}>
          <div className={styles.session_title_row}>
            <h4 className={styles.session_device}>{device}</h4>
            {current && <span className={styles.current_badge}>{content.current}</span>}
          </div>
          {os && <p className={styles.session_os}>{os}</p>}
        </div>
      </div>
    );
  };

  return (
    <section className={styles.page}>
      <header className={styles.section_header}>
        <div className={styles.heading_copy}>
          <h2 className={styles.section_title}>{content.activeSessions}</h2>
          <p className={styles.section_intro}>{content.sessionsIntro}</p>
        </div>
        <Button
          type="button"
          variant="primary"
          className={styles.terminate_all_button}
          onClick={terminateAllOtherSessions}
          disabled={
            isLoading ||
            isError ||
            !sessions_view.others.length ||
            isTerminatingAll ||
            isTerminatingOne
          }
        >
          <Icon iconId="log-out-outline" width="20" height="20" />
          {content.terminateAllOtherSessions}
        </Button>
      </header>

      {mutationError && (
        <p role="alert" className={styles.state_text}>
          {content.terminateFailed}
        </p>
      )}
      {isLoading && (
        <p role="status" className={styles.state_text}>
          {content.loadingSessions}
        </p>
      )}
      {isError && (
        <p role="alert" className={styles.state_text}>
          {content.failedToLoadSessions}
        </p>
      )}
      {!isLoading && !isError && sessions_view.current && (
        <div className={styles.session_groups}>
          <section aria-labelledby="current_session_heading" className={styles.session_group}>
            <h3 id="current_session_heading" className={styles.group_title}>
              {content.currentSessionTitle}
            </h3>
            <article
              key={getSessionFingerprint(sessions_view.current)}
              className={`${styles.session_card} ${styles.session_card_current}`}
            >
              <div className={styles.session_main}>
                {renderIdentity(toSessionTitle(sessions_view.current, sessionTexts), true)}
                <p className={styles.session_meta}>
                  {content.ipLabel}: {sessions_view.current.ip || content.unknown}
                </p>
                <p className={styles.session_meta}>
                  <Icon iconId="calendar-outline" width="18" height="18" />
                  <span>
                    {content.lastVisitLabel}
                    <br />
                    {formatLastActive(sessions_view.current.lastActive, sessionTexts)}
                  </span>
                </p>
              </div>
            </article>
          </section>
          <section aria-labelledby="other_sessions_heading" className={styles.session_group}>
            <h3 id="other_sessions_heading" className={styles.group_title}>
              {content.otherSessionsTitle} ({sessions_view.others.length})
            </h3>
            {sessions_view.others.length === 0 && (
              <p className={styles.empty_state}>{content.noOtherSessions}</p>
            )}
            <div className={styles.sessions_list}>
              {sessions_view.others.map((session) => (
                <article key={getSessionFingerprint(session)} className={styles.session_card}>
                  <div className={styles.session_main}>
                    {renderIdentity(toSessionTitle(session, sessionTexts))}
                    <p className={styles.session_meta}>
                      {content.ipLabel}: {session.ip || content.unknown}
                    </p>
                    <p className={styles.session_meta}>
                      <Icon iconId="calendar-outline" width="18" height="18" />
                      <span>
                        {content.lastVisitLabel}
                        <br />
                        {formatLastActive(session.lastActive, sessionTexts)}
                      </span>
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="text"
                    className={styles.terminate_button}
                    disabled={isTerminatingAll || isTerminatingOne}
                    onClick={() => terminateSession(session.deviceId)}
                  >
                    {content.terminate}
                  </Button>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
