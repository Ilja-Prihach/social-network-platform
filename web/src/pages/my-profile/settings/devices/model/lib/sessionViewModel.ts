import type { SessionItem } from '@/entities/auth/api/authApi';

export type DevicesTexts = {
  na: string;
  unknown: string;
  unknownBrowser: string;
  unknownOs: string;
  unknownDevice: string;
};

export type SessionsView = {
  current: SessionItem | null;
  others: SessionItem[];
};

export const getSessionFingerprint = (session: SessionItem): string => session.deviceId;

export const formatLastActive = (iso: string, texts: DevicesTexts): string => {
  if (!iso) return texts.na;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
};

export const toSessionTitle = (session: SessionItem, texts: DevicesTexts): string => {
  const agent = session.userAgent ?? '';
  const browser = [/Edg\//, /Firefox\//, /Chrome\//, /Version\/.*Safari\//].findIndex((pattern) =>
    pattern.test(agent),
  );
  const browserName = ['Edge', 'Firefox', 'Chrome', 'Safari'][browser] ?? texts.unknownBrowser;
  const os = /(Windows NT|Android|(?:iPhone|CPU) OS|Mac OS X)[ /]([\d_.]+)/.exec(agent);
  const osName = os?.[1] ?? (/Linux/.test(agent) ? 'Linux' : texts.unknownOs);
  const osVersion = os?.[2].replaceAll('_', '.') ?? texts.na;
  const device = /Mobile|Android|iPhone|iPad/.test(agent)
    ? 'Mobile'
    : /Windows NT|Mac OS X|Linux/.test(agent)
      ? 'Desktop'
      : texts.unknownDevice;
  return `${browserName} ${device} (${osName} ${osVersion})`;
};

export const buildSessionsView = (
  currentSession: SessionItem | undefined,
  otherSessions: SessionItem[],
): SessionsView => ({
  current: currentSession ?? null,
  others: otherSessions.filter((session) => session.deviceId !== currentSession?.deviceId),
});
