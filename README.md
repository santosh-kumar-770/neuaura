# NEUAURA — Breaking Language Barriers Through Voice

**A multilingual voice-powered restaurant communication and order management platform.**

NEUAURA helps restaurant customers and staff communicate naturally even when they speak different languages. Customers can speak in their preferred language while waiters receive translated messages and audio playback in theirs, making restaurant interactions easier and more accessible.

One codebase (`src/App.jsx` + React + Vite) powers three outputs:
- **Website** (desktop & mobile browsers)
- **Android app** (via Capacitor in `android/`)
- **iOS app** (via Capacitor in `ios/`)

> **Prototype Note:** Orders, tables, conversation history, and feedback are stored **in memory** only. Refreshing the page or closing the app clears current session data.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React 19, Vite 8 |
| Mobile Shell | Capacitor 8 (`@capacitor/core`, `@capacitor/android`, `@capacitor/ios`) |
| Backend | Node.js, Express 5 |
| Speech-to-Text | Sarvam AI Saaras (`saaras:v4`) |
| Translation | Sarvam AI Mayura (`mayura:v1`) |
| Text-to-Speech | Sarvam AI Bulbul (`bulbul:v3`, MP3) |

## Supported Languages

- English (`en-IN`)
- Hindi (`hi-IN`)
- Telugu (`te-IN`)

---

## Important Rule for Mobile Builds

**After EVERY web change (`src/`, `index.html`, `.env`), you MUST rebuild and sync before opening or running Android Studio / Xcode:**

```bash
npm run build
npx cap sync
```

(Or run `npm run cap:sync`.)

---

## Environment Variables

- **Frontend (`.env` / build-time):**
  - `VITE_API_BASE_URL` — **Required.** No `localhost` fallback exists in frontend code.
    - Local development: `http://localhost:5000`
    - Deployed website & Android/iOS apps: your deployed **HTTPS** backend URL (e.g. `https://api.yourdomain.com`).
    - Phone microphones require a secure context (`https://`, `capacitor://localhost`, or `https://localhost`), and phones cannot reach `localhost` on your PC.
- **Backend (`backend/.env`):**
  - `SARVAM_API_KEY` — Your Sarvam AI subscription key (keep **only** in `backend/.env` or server environment variables; never put it in frontend code, `.env`, `capacitor.config.ts`, or git).
  - `PORT` — Port for Express (default `5000`).
  - `ALLOWED_ORIGINS` — Comma-separated CORS allow-list (for example `https://app.yourdomain.com,capacitor://localhost,https://localhost`). Never use `*` in production.

---

## (a) Run Website Locally

1. Start the backend:
   ```bash
   cd backend
   cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env
   # Add your real SARVAM_API_KEY in backend/.env
   npm install
   npm start
   ```
2. In a second terminal (from the project root), start the frontend:
   ```bash
   cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env (sets VITE_API_BASE_URL=http://localhost:5000)
   npm install
   npm run dev
   ```
3. Open:
   - Frontend: `http://localhost:5173`
   - Backend health check: `http://localhost:5000/api/health`

---

## (b) Deploy Backend & Website

### 1. Deploy Backend (HTTPS) on Render, Railway, or Fly.io

The backend (`backend/`) must be hosted on **HTTPS** before testing the phone apps:
1. Deploy the `backend/` folder as a Node.js service:
   - Build / install command: `npm install`
   - Start command: `npm start`
2. Configure environment variables on your hosting provider:
   - `SARVAM_API_KEY=<your_real_sarvam_key>`
   - `PORT=5000` (or the platform-assigned `PORT`)
   - `ALLOWED_ORIGINS=https://your-deployed-website.com,capacitor://localhost,https://localhost`
3. Verify `GET https://your-backend-url.com/api/health` returns `{ "success": true, "sarvamConfigured": true }`.

### 2. Build & Deploy Website

Build `dist/` pointing to your HTTPS backend:

```bash
# macOS / Linux
VITE_API_BASE_URL=https://your-backend-url.com npm run build

# Windows PowerShell
$env:VITE_API_BASE_URL="https://your-backend-url.com"; npm run build
```

Upload the generated `dist/` folder to any static HTTPS host (Vercel, Netlify, Cloudflare Pages, Firebase Hosting, etc.). Test locally with `npm run preview`.

---

## (c) Run Android App on a Real Phone (Debug Build)

1. Install **Android Studio** (with Android SDK & Platform-Tools) on Windows or macOS.
2. Build the web bundle with your **HTTPS backend URL** and sync Capacitor:
   ```powershell
   $env:VITE_API_BASE_URL="https://your-backend-url.com"
   npm run build
   npx cap sync android
   ```
3. Open the Android project in Android Studio:
   ```bash
   npx cap open android
   ```
4. Wait for Gradle sync to finish.
5. Enable **Developer Options** and **USB Debugging** on your Android phone and connect it via USB.
6. Select your phone in the device dropdown and click **Run** (▶) to install the debug build.
7. Grant microphone permission when prompted on the first recording.

---

## (d) Run iOS App on a Real Phone (Mac Required)

> **Windows vs Mac note:** Web builds, `npx cap sync`, Android builds, and asset generation all work on **Windows**. Compiling, signing, and running the `ios/` Xcode project on an iPhone or submitting to App Store / TestFlight **requires macOS with Xcode**.

1. Copy/pull the repository (including `ios/`, `package.json`, `capacitor.config.ts`) onto a Mac with **Xcode** installed.
2. Install Node dependencies, build with your **HTTPS backend URL**, and sync iOS:
   ```bash
   npm install
   VITE_API_BASE_URL=https://your-backend-url.com npm run build
   npx cap sync ios
   ```
3. Open Xcode:
   ```bash
   npx cap open ios
   ```
4. In Xcode, select the **App** target → **Signing & Capabilities**, choose your **Apple Developer Team**, and verify/customize the **Bundle Identifier** (`com.neuaura.app` or your own reverse-domain ID).
5. Connect your iPhone via USB, trust the computer, select your iPhone as the run destination, and press **Run** (▶).
6. Grant microphone permission when prompted (`NSMicrophoneUsageDescription` in `ios/App/App/Info.plist`).

---

## (e) Release Builds for Google Play & App Store / TestFlight

### Google Play (Release `.aab`)

1. Build and sync with your production HTTPS backend:
   ```powershell
   $env:VITE_API_BASE_URL="https://your-backend-url.com"
   npm run build
   npx cap sync android
   ```
2. Open `android/` in Android Studio (`npx cap open android`).
3. Update `versionCode` and `versionName` in `android/app/build.gradle` when releasing updates.
4. Go to **Build → Generate Signed Bundle / APK → Android App Bundle**, create/select your upload keystore (keep it backed up safely!), and generate the release `.aab`.
5. Upload the `.aab` in **Google Play Console**.

### App Store / TestFlight (Release Archive on Mac)

1. Build and sync with your production HTTPS backend:
   ```bash
   VITE_API_BASE_URL=https://your-backend-url.com npm run build
   npx cap sync ios
   ```
2. Open Xcode (`npx cap open ios`).
3. Select **Any iOS Device (arm64)** as the destination.
4. Increment `Version` and `Build` in **App target → General**.
5. Go to **Product → Archive**, then use **Distribute App → TestFlight & App Store** in the Xcode Organizer to upload to **App Store Connect**.

---

## Project Structure

```text
neuaura/
├── android/                  # Capacitor Android Studio project
├── ios/                      # Capacitor Xcode project (Swift Package Manager)
├── assets/                   # Generated icon & splash source PNGs (from public/favicon.svg)
├── backend/
│   ├── server.js             # Express 5 + Sarvam AI proxy + CORS allow-list
│   ├── package.json
│   └── .env.example
├── public/
│   └── favicon.svg           # Source artwork for web favicon & mobile icons/splash
├── src/
│   ├── App.jsx               # Main React UI, voice capture, menu extraction, kitchen/management/feedback
│   ├── App.css               # Responsive styles + mobile safe-area & touch-target fixes
│   ├── index.css
│   └── main.jsx
├── capacitor.config.ts       # NEUAURA / com.neuaura.app / webDir: dist
├── .env.example
├── package.json
└── README.md
```
