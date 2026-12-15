// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

import { describe, expect, it } from "vitest";
import { onSite } from "../server/search";
import { removeAll } from "../src/html";

describe("html helpers", () => {
  it("removes what a removal joins together", () => {
    expect(removeAll("a<scr<b>ipt>c", /<[^<>]+>/g)).toBe("ac");
    expect(removeAll("plain", /<[^>]+>/g)).toBe("plain");
  });

  it("matches a site and its subdomains only", () => {
    expect(onSite("ultimate-guitar.com", "ultimate-guitar.com")).toBe(true);
    expect(onSite("tabs.ultimate-guitar.com", "ultimate-guitar.com")).toBe(true);
    expect(onSite("notultimate-guitar.com", "ultimate-guitar.com")).toBe(false);
  });
});
