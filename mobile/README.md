# BirCib — Mobile (Expo / React Native)

React Native port of the BirCib web app (`../src`), built with Expo SDK 58.
Uses the same Firebase project/backend as the web app.

## Setup

```bash
cd mobile
npm install
```

Copy `.env.example` to `.env` and fill in the Firebase values (already
pre-filled with the same project the web app uses) plus a Gemini API key if
you want the AI analysis tab to work:
https://aistudio.google.com/app/apikey

## Run during development

```bash
npx expo start
```

Scan the QR code with **Expo Go** on your Android phone for the fastest
feedback loop. Note: Expo Go only works while no extra native modules are
added beyond what's already installed here — if you add a library with
native code, use a development build instead (`npx expo run:android`).

## Building an installable APK

This project doesn't have the Android SDK installed locally, so APKs are
built in the cloud with EAS Build:

```bash
npx eas-cli login            # one-time, needs your Expo account (free)
npx eas-cli build -p android --profile preview
```

The `preview` profile in `eas.json` is configured to output a `.apk` (not
the default `.aab`), so you can install it directly on a device without
going through the Play Store. EAS gives you a download link when the build
finishes.

## What differs from the web app

- **No NativeWind/Tailwind.** Only a release-candidate version of NativeWind
  exists for this Expo SDK, so styling uses plain `StyleSheet.create()` with
  shared tokens in `src/styles/theme.js` instead.
- **No TensorFlow.js.** `@tensorflow/tfjs-react-native` has no confirmed
  support for React Native's New Architecture (required by this Expo SDK),
  so the on-device "neural network" forecast branch was dropped.
  `src/services/mlAnalysis.js` always uses the statistical/smoothing
  forecast the web app already used as its fallback — same output shape,
  `metadata.modelType` is now always `"statistical"`.
- **Excel import/export** goes through `expo-document-picker` +
  `expo-file-system` (base64) + `expo-sharing` instead of browser
  File/Blob APIs and auto-downloads.
- **Firebase Auth persistence** uses AsyncStorage
  (`getReactNativePersistence`) instead of browser storage.
- Mouse-hover chart tooltips in the transaction graphs became tap-to-show
  tooltips (touchscreens have no hover).
