# Store listing (draft, not submitted)

Copy for Google Play and the App Store (docs/MOBILE.md §9). Plain text only, no
YouTube logo or other Google marks anywhere in the listing, icon or
screenshots. "YouTube" appears only as a plain word that says which export the
app reads (nominative use); "Google Takeout" the same.

## Name

- App name: **Musalytics**
- iOS subtitle (30 chars max): `Your listening history, charted`
- Play short description (80 chars max): `For your Google Takeout YouTube history. Charts that stay on your phone.`

## Full description (Play, 4000 chars max; App Store description)

```
Musalytics turns your watch history export into charts. For your Google Takeout YouTube history: import the export file once, and everything is computed on your phone.

What you get
- Music: favorite artists and tracks, how your taste changes over time, track eras, an estimate of time listened, and a compare mode against a saved snapshot.
- Videos: views per day, week or month, a calendar of active days, hours and weekdays you watch, top channels.
- World map: where the artists you play come from, as dots or a heat map.
- Widgets: On this day, top artists and a calendar on your home screen.
- Library: add newer exports at any time (duplicates are skipped), and move your whole library between devices or to the website as one file.

Private by design
- No account, no ads, no analytics, no tracking.
- Your history stays on the device. It is not uploaded anywhere, unless you export it yourself.
- Two optional network features, each with a switch in Settings: the artist origin lookup sends artist names to MusicBrainz and place names to Open-Meteo, and the update check downloads a small version file. Both are explained the first time they run.
- Optional biometric lock.

How to get your export
Request "YouTube and YouTube Music" history in JSON format at takeout.google.com, then open the downloaded .zip or watch-history.json with Musalytics.

Musalytics is an independent project. It is not affiliated with, endorsed or sponsored by Google or YouTube.
```

## Keywords (App Store, 100 chars max)

`takeout,listening history,music stats,watch history,charts,artists,wrapped,analytics,offline`

## Category

- Play: Music & Audio
- App Store: Music (secondary: Utilities)

## Contact and links (fill in before submission)

- Support URL: `https://github.com/raphvallee/YoutubeAnalytics` (update after the repo rename)
- Privacy policy URL: `PRIVACY_POLICY_URL_PLACEHOLDER` (both stores require one; host the text of `privacy.md` "Privacy policy" on the website)
- Contact email: `CONTACT_EMAIL_PLACEHOLDER`

## Screenshots

`screenshots/android/` holds phone screenshots from the Android emulator
(Pixel_10_Pro, 1280x2856, release build). They show the synthetic 120k dataset
from `musalytics://dev/engine` (invented artist and channel names), never a real
export, and no YouTube logo. Play accepts them as they are (9:20, longest side
under 3840px). Missing: a World Map shot with placed artists (the synthetic
names have no origins; take it on a library whose lookup has finished, with
names you may publish) and App Store screenshots, which need an iPhone
Simulator or device (human, needs a Mac; 6.9" 1320x2868 is the required size).
