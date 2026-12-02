# TensiKu mobile

React, TypeScript, Vite, Tailwind CSS, and Capacitor Android app.

## Browser development

```powershell
npm install
npm run dev
```

By default, the API client uses `http://localhost:3000/api/v1`. To use another
backend, set `VITE_API_BASE_URL` to its origin before starting Vite or building.
The browser keeps access tokens in memory and refresh tokens in an HttpOnly
cookie; selecting **Simpan login di perangkat ini** makes the cookie persistent,
with a 30-day inactivity expiry that is renewed when the session is refreshed.
Android stores tokens in secure storage backed by the Android Keystore only
when that option is selected.

## Android

Android Studio, Android SDK 36, and a compatible JDK are required:

```powershell
npm run build
npm run android:sync
npm run android:open
```

Local notifications request `POST_NOTIFICATIONS` on Android 13+ and
`SCHEDULE_EXACT_ALARM` on Android 12+ when the user enables reminders.
`RECEIVE_BOOT_COMPLETED` is declared by the local-notifications plugin so
scheduled reminders can be restored after a reboot. Android Studio can build a
debug APK from **Build > Build APK(s)**. Test alarm behavior on a physical
device as well as an emulator.

## Google Play release

The Android package ID is `id.tensiku.app`. Keep it unchanged after publishing.
Each update must use a higher `versionCode` in
`android/app/build.gradle`.

Create an upload keystore locally and keep a secure backup outside the
repository. Do not share it or commit it:

```powershell
keytool -genkeypair -v -keystore tensiku-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

In the same PowerShell session, configure the keystore values (use the actual
path and credentials chosen when generating it):

```powershell
$env:ANDROID_KEYSTORE_PATH = "C:\secure\keys\tensiku-upload.jks"
$env:ANDROID_KEYSTORE_PASSWORD = "<keystore password>"
$env:ANDROID_KEY_ALIAS = "upload"
$env:ANDROID_KEY_PASSWORD = "<key password>"
$env:VITE_API_BASE_URL = "https://<your-production-api-origin>"
```

Then build the web app with the production API URL, sync Android assets, and
create the signed Android App Bundle:

```powershell
npm run build
npm run android:sync
Set-Location android
.\gradlew.bat bundleRelease
```

The bundle is written to
`android\app\build\outputs\bundle\release\app-release.aab`. Release builds
fail early if the signing variables, keystore file, or HTTPS production API
URL are missing. Never put the keystore passwords in source control or shared
build logs.

Before submitting in Play Console, test the signed release on real devices and
complete the current Play Console requirements, including the store listing,
content rating, privacy policy URL, Data safety form, and health-app
declaration. Describe health data collection and sharing accurately; check the
current testing requirements for the developer account. The app needs a
publicly reachable HTTPS production API—do not ship with the development
`localhost` URL.

The browser does not deliver native alarms. Notification bodies do not include
medication names. Medication education links to its cited NHS and MedlinePlus
sources and is not a substitute for clinical advice.
