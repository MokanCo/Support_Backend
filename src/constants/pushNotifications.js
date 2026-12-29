export const DEVICE_PLATFORM = Object.freeze({ IOS: 'ios', ANDROID: 'android' });
export const DEVICE_PLATFORMS = Object.freeze(Object.values(DEVICE_PLATFORM));

export const PUSH_TYPE = Object.freeze({ MESSAGE: 'message', ANNOUNCEMENT: 'announcement' });

/** Hard limit of the FCM multicast API, per request. */
export const FCM_MULTICAST_LIMIT = 500;

export const ANNOUNCEMENT_STATUSES = Object.freeze(['draft', 'published']);
export const ANNOUNCEMENT_TITLE_MAX = 150;
export const ANNOUNCEMENT_MESSAGE_MAX = 5000;

export const ANNOUNCEMENT_DELIVERY_STATUSES = Object.freeze([
  'not_sent',
  'pending',
  'sending',
  'sent',
  'partial',
  'failed',
  'no_recipients',
]);
