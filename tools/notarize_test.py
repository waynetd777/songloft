# Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

"""Tests for notarize.py's reading of signing.local (`python3 -m unittest discover -s tools -p '*_test.py'`)."""

import unittest

from notarize import problems, settings


class SettingsTest(unittest.TestCase):
    def test_reads_keys_and_skips_comments(self):
        text = (
            "# a comment\nAPPLE_SIGNING_IDENTITY = Developer ID Application: Maya Example (ABCDE12345)\n\n"
            "# NOTARY_PROFILE = old\nNOTARY_PROFILE = orbit  # trailing\n"
        )
        self.assertEqual(
            settings(text),
            {"APPLE_SIGNING_IDENTITY": "Developer ID Application: Maya Example (ABCDE12345)", "NOTARY_PROFILE": "orbit"},
        )

    def test_reads_make_simple_assignments(self):
        self.assertEqual(settings("NOTARY_PROFILE := orbit\n"), {"NOTARY_PROFILE": "orbit"})

    def test_ready(self):
        self.assertEqual(
            problems({"APPLE_SIGNING_IDENTITY": "Developer ID Application: Maya Example (ABCDE12345)", "NOTARY_PROFILE": "orbit"}),
            [],
        )

    def test_other_certificates_and_no_profile_are_refused(self):
        found = problems({"APPLE_SIGNING_IDENTITY": "Apple Development: Maya Example (ABCDE12345)"})
        self.assertEqual(len(found), 2)
        self.assertEqual(len(problems({})), 2)


if __name__ == "__main__":
    unittest.main()
