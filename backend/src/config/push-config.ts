import { createECDH } from 'node:crypto';

export interface PushConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

// Push is optional: incomplete configuration disables this feature, not the messenger.
export function readPushConfig(env: NodeJS.ProcessEnv): PushConfig | undefined {
  if (env.PUSH_ENABLED !== 'true') return undefined;
  try {
    const { VAPID_SUBJECT: subject, VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = env;
    if (!subject || !publicKey || !privateKey || /\s/.test(subject)) return undefined;
    const contact = new URL(subject);
    if (contact.protocol === 'mailto:') {
      if (!/^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(contact.pathname)) return undefined;
    } else if (contact.protocol !== 'https:' || !contact.hostname || contact.username || contact.password) return undefined;
    if (contact.search || contact.hash) return undefined;
    const pub = Buffer.from(publicKey, 'base64url'), priv = Buffer.from(privateKey, 'base64url');
    if (pub.length !== 65 || priv.length !== 32 || pub.toString('base64url') !== publicKey || priv.toString('base64url') !== privateKey) return undefined;
    const key = createECDH('prime256v1');
    key.setPrivateKey(priv);
    if (!key.getPublicKey().equals(pub)) return undefined;
    return { subject, publicKey, privateKey };
  } catch { return undefined; }
}
