import JSZip from 'jszip';

export const CRS_APK_FILENAME = 'nexa-ai-assistant.apk';
export const CRS_AAB_FILENAME = 'nexa-ai-assistant.aab';
export const CRS_INFO_FILENAME = 'CRS-Release-Info.txt';
export const CRS_GUIDE_FILENAME = 'HOW_TO_GET_APK_AND_AAB_FREE.txt';
export const CRS_WIN_BAT_FILENAME = 'Build_APK_and_AAB_Windows.bat';
export const CRS_WORKFLOW_FILENAME = 'build-android-crs.yml';

export function getFreeAndroidGuideText(): string {
  return `====================================================================
HOW TO GET YOUR SIGNED ANDROID .APK & .AAB FOR 100% FREE
====================================================================
No Paid Tools • No Coding Knowledge Required

NOTE ON CLOUD PREVIEW LIMIT:
The live preview container only has 4 GB RAM, which is not enough to
run Google's Android Gradle compiler inside the preview server itself.
You have TWO 100% free options to generate nexa-ai-assistant.apk
and nexa-ai-assistant.aab right into your CRS folder:

--------------------------------------------------------------------
OPTION A (EASIEST — 100% FREE IN BROWSER, ZERO INSTALLS):
Use Free GitHub Actions Cloud Builder
--------------------------------------------------------------------
1. Create a free GitHub account (github.com) and upload your project
   (the workflow file ".github/workflows/build-android-crs.yml" is
   already included in your project and in this CRS folder!).
2. Open the "Actions" tab on GitHub -> Click "Build Nexa Android APK
   & AAB into CRS Folder" -> Click "Run workflow".
3. Wait ~2 minutes. GitHub's free cloud servers compile BOTH:
   - CRS/nexa-ai-assistant.apk (signed, ready to tap & install on Android)
   - CRS/nexa-ai-assistant.aab (signed, ready for Google Play Console)
4. Click "CRS-Nexa-Android-APK-AAB" at the bottom to download them
   straight to your Windows Downloads / Desktop CRS folder!

--------------------------------------------------------------------
OPTION B (LOCAL WINDOWS PC — 100% FREE):
--------------------------------------------------------------------
If Android Studio (free from developer.android.com/studio) is
installed on your Windows PC:
1. Extract your exported project folder on Windows.
2. Copy "Build_APK_and_AAB_Windows.bat" into the project root folder
   (the folder that contains "android" and "package.json").
3. Double-click "Build_APK_and_AAB_Windows.bat".
   It automatically builds BOTH files into your CRS\\ folder!
====================================================================
`;
}

export function getWindowsCrsBuilderBat(): string {
  return `@echo off
title NEXA - Build Signed Android APK & AAB into CRS Folder
color 0B
cd /d "%~dp0"

if not exist "android\\gradlew.bat" (
  if exist "..\\android\\gradlew.bat" (
    cd /d "%~dp0.."
  ) else (
    echo [!] Place this file in the NEXA project root folder (next to package.json and android\\).
    pause
    exit /b 1
  )
)

echo ==================================================================
echo    NEXA AI Vision Assistant - Free APK & AAB Builder (CRS Folder)
echo ==================================================================
echo.
echo [1/3] Building web app & syncing Android project...
call npm run build
call npx cap sync android

echo.
echo [2/3] Compiling signed Release APK and AAB...
cd android
call gradlew.bat assembleRelease bundleRelease
if %ERRORLEVEL% NEQ 0 (
  echo.
  echo [ERROR] Android SDK or Java 21 was not found on this PC.
  echo Tip: Install free Android Studio OR use the included GitHub Actions
  echo workflow (.github\\workflows\\build-android-crs.yml) for 1-click cloud builds!
  pause
  exit /b 1
)
cd ..

echo.
echo [3/3] Copying outputs into CRS folder...
if not exist "CRS" mkdir "CRS"
copy /Y "android\\app\\build\\outputs\\apk\\release\\app-release.apk" "CRS\\nexa-ai-assistant.apk"
copy /Y "android\\app\\build\\outputs\\bundle\\release\\app-release.aab" "CRS\\nexa-ai-assistant.aab"

echo.
echo ==================================================================
echo [SUCCESS] Your updated APK and AAB are now in:
echo    %cd%\\CRS\\nexa-ai-assistant.apk
echo    %cd%\\CRS\\nexa-ai-assistant.aab
echo ==================================================================
explorer "%cd%\\CRS"
pause
`;
}

export function getGitHubWorkflowYml(): string {
  return `name: Build Nexa Android APK & AAB into CRS Folder

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

jobs:
  build-android-crs:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Setup Java 21
        uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '21'

      - name: Install dependencies & build web assets
        run: |
          npm install
          npm run build
          npx cap sync android

      - name: Build Signed Release APK & AAB
        working-directory: android
        run: |
          chmod +x gradlew
          ./gradlew assembleRelease bundleRelease --no-daemon

      - name: Copy APK & AAB into CRS folder
        run: |
          mkdir -p CRS
          cp android/app/build/outputs/apk/release/app-release.apk CRS/nexa-ai-assistant.apk
          cp android/app/build/outputs/bundle/release/app-release.aab CRS/nexa-ai-assistant.aab

      - name: Upload CRS APK & AAB Artifacts (Free 1-Click Download)
        uses: actions/upload-artifact@v4
        with:
          name: CRS-Nexa-Android-APK-AAB
          path: |
            CRS/nexa-ai-assistant.apk
            CRS/nexa-ai-assistant.aab
            CRS/CRS-Release-Info.txt
`;
}

export async function buildCrsFallbackZipBytes(): Promise<Uint8Array> {
  const zip = new JSZip();
  const crsFolder = zip.folder('CRS')!;

  const infoText = `====================================================================
NEXA AI VISION ASSISTANT — CRS ANDROID RELEASE FOLDER
====================================================================
App Name:      Nexa AI Vision Assistant
Package ID:    com.remix.nexa.ai
Version:       2.0.0 (Build 2)
Updated At:    ${new Date().toISOString()}

FILES IN CRS FOLDER:
- ${CRS_GUIDE_FILENAME} (Free zero-coding cloud & Windows steps)
- ${CRS_WIN_BAT_FILENAME} (1-click Windows builder for CRS\\)
- ${CRS_WORKFLOW_FILENAME} (Free GitHub Actions cloud APK + AAB builder)

NOTE: Pre-compiled .apk / .aab binaries require running either Option A
(free GitHub Actions cloud builder) or Option B (Build_APK_and_AAB_Windows.bat).
====================================================================
`;

  crsFolder.file(CRS_INFO_FILENAME, infoText);
  crsFolder.file(CRS_GUIDE_FILENAME, getFreeAndroidGuideText());
  crsFolder.file(CRS_WIN_BAT_FILENAME, getWindowsCrsBuilderBat());
  crsFolder.file(CRS_WORKFLOW_FILENAME, getGitHubWorkflowYml());

  return zip.generateAsync({
    type: 'uint8array',
    platform: 'DOS',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
