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

The browser does not deliver native alarms. Notification bodies do not include
medication names. Medication education links to its cited NHS and MedlinePlus
sources and is not a substitute for clinical advice.
