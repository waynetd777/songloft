// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

package com.wayned.songloft

import android.service.notification.NotificationListenerService

// Notification access, given once in Settings, lets Songloft see other apps' players (MainActivity's
// playIn): Listen asks Apple Music's to play the song. Nothing is read from the notifications.
class MediaListener : NotificationListenerService()