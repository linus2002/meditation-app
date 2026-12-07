import { Suspense } from 'react';

import { RoomView } from '@/components/rooms/room-view';

// Reads `?code=` for the room, which needs Suspense.
export default function RoomPage() {
  return (
    <Suspense fallback={<div className="min-h-full bg-canvas" aria-hidden="true" />}>
      <RoomView />
    </Suspense>
  );
}
