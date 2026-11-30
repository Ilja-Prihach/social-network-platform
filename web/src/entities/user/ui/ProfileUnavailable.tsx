'use client';

import { useDictionary } from 'next-intlayer';
import content from '../profile-unavailable.content';

export function ProfileUnavailable() {
  const text = useDictionary(content);
  return (
    <section>
      <h1>{text.title}</h1>
      <p>{text.description}</p>
    </section>
  );
}

export function ProfileLoadError() {
  const text = useDictionary(content);
  return <p role="alert">{text.loadError}</p>;
}
