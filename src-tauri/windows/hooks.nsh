; Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
; SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

; The uninstaller's "Delete the application data" box clears %APPDATA%\<identifier>, where the
; songs, sets and backups are (store.rs). With the box ticked, and not for an update, the update
; installers the updater left in Temp go too.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    FindFirst $0 $1 "$TEMP\${PRODUCTNAME}-*-updater-*"
    ${DoWhile} $1 != ""
      RmDir /r "$TEMP\$1"
      FindNext $0 $1
    ${Loop}
    FindClose $0
  ${EndIf}
!macroend
