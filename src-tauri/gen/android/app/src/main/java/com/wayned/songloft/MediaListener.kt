package com.wayned.songloft

import android.service.notification.NotificationListenerService

// Notification access, given once in Settings, lets Songloft see other apps' players (MainActivity's
// playIn): Listen asks Apple Music's to play the song. Nothing is read from the notifications.
class MediaListener : NotificationListenerService()