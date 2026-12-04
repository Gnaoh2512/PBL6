import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';

// Notification payloads are displayed by Android when the app is backgrounded.
// Registering the handler is still required for data messages and tap startup.
setBackgroundMessageHandler(getMessaging(), async () => {});
