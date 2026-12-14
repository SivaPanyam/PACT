# PACT Native Android Companion — Future Roadmap & Reference Architecture

> **Honest Status: Future Roadmap / Starter Reference Only (Not a Buildable Android Project Yet).**
> This directory currently contains an architecture design document and a starter Kotlin `NotificationListenerService` reference file (`PactNotificationListenerService.kt`). It does **not** yet include a Gradle build project, AndroidManifest, Room database DAOs, WorkManager sync worker, or Play-ready APK.
>
> In the live web application, this capability is transparently labelled **`Native application required`** on the Connectors screen alongside an interactive browser **Android Notification Simulator** that exercises the exact OTP-exclusion and commitment-extraction rules.

## 1. Why a Native Companion Is on the Roadmap
Web browsers intentionally cannot access OS-level Android notifications. A future Kotlin + Jetpack Compose companion will run on-device filtering before syncing approved commitment candidates to the PACT API.

## 2. Planned Native Modules (Not Yet Built)
| Module | Planned Android API / Library | Status |
|---|---|---|
| **Notification Listener** | `NotificationListenerService` | Starter Kotlin filter scaffold included (`PactNotificationListenerService.kt`); Room queue wiring pending |
| **Share-Sheet Receiver** | `Intent.ACTION_SEND` | Planned (Web Share Target is already implemented in the PWA) |
| **On-Device OCR & Redaction** | Google ML Kit Text Recognition v2 | Planned (Client-side Canvas image redaction is implemented in the PWA) |
| **Offline Queue & Storage** | Room SQLite + EncryptedSharedPreferences | Planned |
| **Background Sync** | `WorkManager` (`NetworkType.CONNECTED`) | Planned |
| **Gradle Project & Manifest** | `build.gradle.kts`, `AndroidManifest.xml`, permission flow | Planned |

## 3. Privacy & Play Store Compliance Rules
1. Explicit opt-in package allowlist — never inspect non-allowlisted apps.
2. Hard on-device drop for OTPs, login verification codes, MPINs, and passwords.
3. Human-in-the-loop review inbox before adding any commitment to the ledger.
