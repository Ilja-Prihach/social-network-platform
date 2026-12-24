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
          {content.terminateAllOtherSessions}
        </Button>
      </header>

      <p className={styles.state_text}>{content.activityAccuracy}</p>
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
                <div className={styles.session_title_row}>
                  <h4 className={styles.session_device}>
                    {toSessionTitle(sessions_view.current, sessionTexts)}
                  </h4>
                  <span className={styles.current_badge}>{content.current}</span>
                </div>
                <p className={styles.session_meta}>
                  {content.ipLabel}: {sessions_view.current.ip || content.unknown}
                </p>
                <p className={styles.session_meta}>
                  {content.lastVisitLabel}:{' '}
                  {formatLastActive(sessions_view.current.lastActive, sessionTexts)}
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
                    <div className={styles.session_title_row}>
                      <h4 className={styles.session_device}>
                        {toSessionTitle(session, sessionTexts)}
                      </h4>
                    </div>
                    <p className={styles.session_meta}>
                      {content.ipLabel}: {session.ip || content.unknown}
                    </p>
                    <p className={styles.session_meta}>
                      {content.lastVisitLabel}: {formatLastActive(session.lastActive, sessionTexts)}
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
