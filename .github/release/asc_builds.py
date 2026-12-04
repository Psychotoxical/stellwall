"""Whether TestFlight needs a fresh build, through the App Store Connect API.

A TestFlight build expires 90 days after its upload. When the build that lasts longest ends within
a month (or there is none), a weekly run uploads the latest release again under a new build number,
so the family's iPhones keep the app without a release.

    asc_builds.py due   # prints "true" or "false"

Needs API_KEY_ID, API_ISSUER and the key file at API_KEY_PATH; PyJWT with cryptography.
"""
import datetime as dt
import sys
import urllib.parse

from asc_certs import _call

API = "https://api.appstoreconnect.apple.com/v1"
BUNDLE_ID = "app.stellwall"
MARGIN = dt.timedelta(days=30)


def due(builds: list[dict], now: str) -> bool:
    """True when no build that has not expired lasts longer than a month from now."""
    at = dt.datetime.fromisoformat(now)
    ends = [
        dt.datetime.fromisoformat(b["attributes"]["expirationDate"])
        for b in builds
        if not b["attributes"].get("expired") and b["attributes"].get("expirationDate")
    ]
    return not ends or max(ends) - at < MARGIN


def _builds() -> list[dict]:
    apps = _call("GET", f"{API}/apps?" + urllib.parse.urlencode({"filter[bundleId]": BUNDLE_ID}))["data"]
    if not apps:
        raise SystemExit(f"no app with bundle id {BUNDLE_ID}")
    query = {"filter[app]": apps[0]["id"], "sort": "-uploadedDate", "limit": "20", "fields[builds]": "expirationDate,expired"}
    return _call("GET", f"{API}/builds?" + urllib.parse.urlencode(query))["data"]


def main(argv: list[str]) -> int:
    if argv == ["due"]:
        print("true" if due(_builds(), dt.datetime.now(dt.timezone.utc).isoformat()) else "false")
        return 0
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
