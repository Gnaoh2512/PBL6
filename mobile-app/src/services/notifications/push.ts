// Native FCM is resolved only by Android. Keep web bundles free of Firebase native imports.
export async function registerForPush(): Promise<void> {}
export async function unregisterPush(): Promise<void> {}
export async function clearPushTokenLocally(): Promise<void> {}
export function subscribeToPushMessages(_handlers: {
  onForeground: (message: { notification?: { title?: string; body?: string }; data?: Record<string, string> }) => void;
  onOpen: (message: { data?: Record<string, string> }) => void;
}): () => void { return () => {}; }
