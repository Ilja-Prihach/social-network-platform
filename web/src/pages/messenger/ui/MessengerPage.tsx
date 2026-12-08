import { Suspense } from 'react';
import { Messenger } from '@/widgets/messenger';

export function MessengerPage() {
  return (
    <Suspense fallback={null}>
      <Messenger />
    </Suspense>
  );
}
