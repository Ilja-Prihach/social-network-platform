const allowedHosts = new Set(['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com']);

export function pushEndpoint(input: string): URL {
  const url = new URL(input);
  if (input.length > 4096 || input !== input.trim() || url.protocol !== 'https:' || url.username || url.password || url.hash ||
    (url.port && url.port !== '443') || (!allowedHosts.has(url.hostname) && !/^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname)))
    throw new Error('Push endpoint is unavailable');
  return url;
}
