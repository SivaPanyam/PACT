# PACT Native Android Companion Architecture (Kotlin + Jetpack Compose)

> **Status:** Native Android companion specification & starter service scaffold. Because web browsers cannot read OS-level Android notifications, the web app exposes this capability transparently as **Native application required** alongside an interactive **Android Notification Simulator** on the Connectors screen.

## 1. Purpose
The PACT Android Companion extends the PACT web platform to capture real-world commitments seamlessly on Android while enforcing **strict on-device privacy filtering** before any data reaches the server or Gemini API.

## 2. Core Native Modules
| Module | Android API / Library | Responsibility |
|---|---|---|
| **Notification Listener** | `NotificationListenerService` | Listens only to user-allowlisted packages (e.g., e-commerce, courier, support, UPI credit apps). Drops OTPs, passwords, banking login alerts, and personal chat messages locally on-device. |
| **Share-Sheet Receiver** | `Intent.ACTION_SEND` / `ACTION_SEND_MULTIPLE` | Accepts shared screenshots, PDFs, WhatsApp messages, and receipts directly from any Android app into PACT Smart Capture. |
| **On-Device OCR** | Google ML Kit Text Recognition v2 | Pre-extracts receipt/screenshot text locally to support offline queueing and local OTP/PII redaction prior to upload. |
| **Voice Quick-Capture** | `MediaRecorder` + Quick Settings Tile | Records 1-tap voice notes after vendor calls and queues encrypted audio for `/api/capture/audio`. |
| **Offline Persistence** | Room SQLite + EncryptedSharedPreferences | Stores pending capture items and local commitment snapshots for zero-connectivity viewing. |
| **Background Sync** | `WorkManager` (`NetworkType.CONNECTED`) | Syncs approved capture items to the PACT Express API (`/api/capture/*`) using Bearer workspace tokens. |

## 3. Privacy & Play Store Compliance Safeguards
1. **Explicit Opt-In Allowlist:** No app notifications are inspected unless the user manually grants `BIND_NOTIFICATION_LISTENER_SERVICE` and selects specific app packages.
2. **Local-First Redaction:** OTP codes, MPINs, card numbers, PAN, Aadhaar, and login alerts are filtered on-device (see `PactNotificationListenerService.kt`) and never transmitted.
3. **Human-in-the-Loop:** Captured candidates appear in an approval inbox before modifying the Commitment Ledger.
4. **SMS / Call Log Policy:** Uses Play-compliant Share Sheet & Notification Listener rather than broad `READ_SMS` permissions unless explicitly approved for enterprise/personal sideloading.

## 4. Reference File Included
- `PactNotificationListenerService.kt` — Production-structured Kotlin implementation of the allowlisted notification listener with on-device OTP exclusion and relevance gating.
