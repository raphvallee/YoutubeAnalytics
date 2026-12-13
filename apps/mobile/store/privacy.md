# Privacy declarations (draft, not submitted)

Drafts for App Store Connect "App Privacy", the Google Play "Data safety" form,
the Play foreground service declaration and the privacy policy page
(docs/MOBILE.md §9). Re-check every answer against the build that is actually
submitted: a new SDK or network call changes them.

## What the app does with data (the facts the answers rest on)

- No account, no sign-in, no ads, no analytics or crash-reporting SDK, no
  tracking, no third-party SDK that sends data.
- The imported history, likes, snapshots and the origin cache live in the app's
  private storage (SQLite + pack files). They leave the device only when the
  user exports a library file or shares a chart image through the system share
  sheet, or (Android) when the user turns on "Include in device backup", which
  hands one library copy to the user's own Android Auto Backup.
- **Artist origin lookup** (on by default, switch in Settings, one-time notice
  sheet before the first run): sends artist names to MusicBrainz
  (`musicbrainz.org`) and place names to Open-Meteo geocoding
  (`geocoding-api.open-meteo.com`). Requests carry a `Musalytics/<version>`
  User-Agent with the project URL, no identifiers. The answers are cached on
  the device. Those services see the requester's IP address, as for any HTTP
  request; the app sends no user identifier.
- **Update check** (on by default, switch in Settings): downloads
  `version.json` from the project website (GitHub Pages). No data is sent
  beyond the request itself.
- Takeout download: "Open takeout.google.com" opens Google's own page in the
  in-app browser; the app does not read that session.

## App Store Connect: App Privacy

Answer: **Data Not Collected**.

Reasoning, to keep with the submission: Apple's definition of "collect" is
transmitting data off the device in a way that the developer or a third-party
partner can access for longer than needed to service the request in real time.
Artist and place names sent to MusicBrainz and Open-Meteo are sent only to
answer that lookup, are not linked to a user, and the developer runs no server
that receives them. Caveats:

- These are third-party services, not partners under contract. If App Review
  questions it, the fallback answer is "Other Data > Other User Content, not
  linked to the user, not used for tracking, purpose App Functionality".
- Keep the one-time notice sheet and the Settings switch; they are what makes
  the lookup a disclosed, user-controlled feature.
- Privacy manifest (`PrivacyInfo.xcprivacy`): Expo generates the required-reason
  API entries from the installed modules; check the generated file in the iOS
  build before submission (human, needs a Mac).
- Encryption: `ITSAppUsesNonExemptEncryption` is `false` (HTTPS only).

## Google Play: Data safety

| Question                                                              | Answer                                                                                                    |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Does your app collect or share any of the required user data types?   | **No**                                                                                                    |
| Is all of the user data collected by your app encrypted in transit?   | Not applicable (no data collected); all network requests are HTTPS                                        |
| Do you provide a way for users to request that their data is deleted? | Not applicable (no data collected); Library > Clear data and uninstalling delete everything on the device |

Notes for the form:

- Google's guidance excludes data sent to a third party when it is processed
  ephemerally and only to fulfil the user's request; the origin lookup falls
  under that and under "user-initiated action" (the user can turn it off and is
  told before the first run). If Play review disagrees, declare "App activity >
  Other user-generated content: shared, ephemeral, optional, App functionality".
- Android Auto Backup is the user's own backup (encrypted, Google account of the
  user) and is not "collection" by the developer.
- Permissions to explain if asked: `POST_NOTIFICATIONS` (import and lookup
  progress), `USE_BIOMETRIC` (optional app lock), photo-library write (save a
  chart image), `FOREGROUND_SERVICE_DATA_SYNC` (below).

## Google Play: foreground service declaration (`dataSync`)

Play Console > App content > Foreground service permissions >
`FOREGROUND_SERVICE_DATA_SYNC`:

- **Feature:** Artist origin lookup. After an import, the app looks up the
  birth or foundation place of each artist in the user's history (MusicBrainz,
  then Open-Meteo geocoding) to draw the World Map. MusicBrainz allows one
  request per second, so a library with a few hundred artists takes several
  minutes.
- **Why a foreground service:** the user starts the lookup (or leaves it on)
  and expects it to finish when they switch apps. The service runs only while
  the lookup has artists left, shows a progress notification with a Stop
  action the whole time, and stops itself when the queue is empty, when the
  user taps Stop, or when the lookup is turned off. Every answer is saved as it
  arrives, so an interrupted run resumes where it stopped.
- **User impact if deferred:** the World Map stays empty or partial until the
  user reopens the app and waits on screen; WorkManager deferral would stretch
  a few minutes of rate-limited requests over hours.
- **Video:** a screen recording showing Import, the notice sheet, the progress
  notification while the app is in the background, and the Stop action (human:
  record on the emulator or a phone and upload the link).

## Privacy policy (text for the website page)

```
Musalytics privacy policy

Musalytics has no account, no ads, no analytics and no tracking. The developer
runs no server that receives your data.

Your imported history, likes, snapshots and artist origins are stored only on
your device. They leave it only when you export a library file or share a
chart image yourself, or, on Android, when you turn on "Include in device
backup", which adds one library copy to your own Android backup.

Two optional features use the network, each with a switch in Settings:
- Artist origin lookup sends artist names to MusicBrainz (musicbrainz.org) and
  place names to Open-Meteo (open-meteo.com) to place artists on the map. No
  identifier is sent. Results are cached on your device.
- Update check downloads a small version file from the project website.

Those services receive your IP address as part of any internet request and
apply their own privacy policies.

Deleting your data: Library > Clear data removes everything the app stored.
Uninstalling the app does the same.

Contact: CONTACT_EMAIL_PLACEHOLDER
```
