// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

/** Takes out every match, again until none is left: removing one can join the text around it into another. */
export function removeAll(s: string, re: RegExp): string {
  let before: string;
  do {
    before = s;
    s = s.replace(re, "");
  } while (s !== before);
  return s;
}
