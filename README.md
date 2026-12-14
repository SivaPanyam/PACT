# PACT — Personal AI Commitment Tracker

> **"Never lose track of what you're promised."**

PACT is a full-stack, mobile-first Progressive Web App (PWA) and desktop intelligence platform powered by Google Gemini that captures real-world promises—refunds, warranty replacements, freelance invoices, security deposits, reimbursements, and service commitments—from cameras, voice notes, screenshots, PDFs, and text, maps their downstream impact in an interactive **Personal Commitment Graph**, and verifies fulfillment with strict human-in-the-loop safeguards.

---

## 1. Quick Start & Commands

### Prerequisites
- Node.js 20+
- A server-side `GEMINI_API_KEY` environment variable (configured in `.env` or runtime secrets; never exposed to the browser)

### Install & Run
```bash
npm install
npm run dev       # Starts full-stack Express + Vite server on http://localhost:3000
```

### Verify, Test & Build
```bash
npm test          # Runs Vitest unit + Express API integration suite
npm run lint      # Runs TypeScript type-checking (tsc --noEmit)
npm run build     # Produces production Vite + PWA bundle in dist/
npm start         # Runs production Express server serving dist/ + /api/*
```

---

## 2. Architecture & Security Overview

- **Frontend (React 19 + TypeScript + Tailwind CSS v4 + Vite PWA)**
  - Mobile-first 5-tab navigation (`Home`, `Commitments`, `Capture`, `Graph`, `Profile`) + 260px desktop sidebar across all 14 application views.
  - Installable PWA with Web Share Target (`share_target`), service worker caching, offline banner, and local cache fallback.
  - English (`en`) and Hindi (`hi`) interface localization + Light/Dark theme.
- **Verified Authentication & Session Isolation (`server/middleware/authAndSecurity.ts`)**
  - **Real Server-Issued Sessions**: Client-generated workspace IDs are rejected (`401`). Every session is signed server-side with `HMAC-SHA256`, issued via `/api/auth/register`, `/api/auth/login`, or `/api/auth/guest`, and revocable via `/api/auth/logout`.
  - **Separated Accounts & Guest Sandboxes**: Personal accounts use per-user salted `scrypt` password hashing (`timingSafeEqual` verification) and are strictly isolated from ephemeral guest demo sessions.
  - **Browser Token Hygiene**: Auth tokens are never stored in `localStorage` or `sessionStorage`; the frontend uses an `HttpOnly; Secure; SameSite=None; Partitioned` session cookie paired with an in-memory Bearer token and CSRF (`X-Requested-With` / `Origin`) validation on state-changing requests.
- **Protected Encrypted Evidence Storage (`server/database/blobStorage.ts` & `server/database/store.ts`)**
  - Binary uploads (receipts, screenshots, PDFs) are never persisted inline inside `.data/pact-db.json`. Each file is encrypted at rest using **AES-256-GCM** in private user-scoped blob files (`.data/evidence-blobs/<userId>/<blobId>.enc`) and streamed strictly via ownership-verified `GET /api/evidence/:id/media` with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
  - Persistence writes use unique atomic temp-file renames and fail loudly (`throw` → HTTP `500`) instead of silently dropping data on disk errors.
- **Pre-Upload Privacy & Consent (`src/components/ImageRedactionEditor.tsx` & `server/security/privacy.ts`)**
  - **On-Device Image Redaction**: Camera photos and screenshots can be masked with an interactive HTML5 `<canvas>` blackout editor *before* any pixels leave the browser.
  - **Explicit Cloud AI Media Consent**: Image and document endpoints require an explicit per-upload consent confirmation (`cloudMediaConsent: true`), enforced in both the UI and backend.
  - **Local Text Redaction**: OTPs, passwords, card numbers, PAN, and Aadhaar numbers are redacted locally prior to Gemini calls, alongside prompt-injection detection, 10 MB MIME validation, and sliding-window rate limiting.
- **Backend AI & Deterministic Engines**
  - **Gemini AI Client (`server/ai/geminiClient.ts`)**: Server-side `@google/genai` SDK using `gemini-4-hydrogen` (structured JSON commitment extraction, multimodal image/PDF parsing, grounded assistant Q&A, follow-up drafting, daily briefing) and `gemini-3.5-transcribe` (voice audio transcription).
  - **Hardened Temporal Engine (`server/engines/temporal.ts`)**: Strict calendar validation rejecting impossible dates (`2026-02-29`, `2026-02-31`, `2026-04-31`, `2026-13-01`), end-of-month clamping for `addMonths` (including leap years such as `2028-02-29`), timezone-mapped regional public holiday calendars (`IN`, `US`, `UK`, `SG` for 2026–2028), and conditional countdown gating.
  - **Lifecycle, Risk, Graph & Verification Engines (`server/engines/`)**: 11-state commitment FSM, explainable 0–100 priority score, interactive SVG Personal Commitment Graph (DFS cycle prevention + BFS delay propagation), and SHA-256 duplicate/payment proof matching strictly enforcing `canAutoResolve: false`.

---

## 3. Verified Test Suite & 104-Case Evaluation Metrics

Automated verification is enforced via GitHub Actions (`.github/workflows/ci.yml`: `npm ci`, `npm run lint`, `npm test`, `npm run build`, `npm audit --audit-level=high`).

- **Vitest Suite (`npm test`)**: **17 / 17 passing** — covers strict date validation, leap-year & month-end clamping, regional holiday skipping, forged-token `401` rejection, `scrypt` account registration/login/logout revocation, AES-256-GCM encrypted blob isolation (`404` cross-user protection + verification that raw binary media is excluded from `pact-db.json`), and honest connector gating (`409` without Demo Mode or completed OAuth).
- **104-Case Deterministic Extraction Baseline (`evaluations/dataset.ts`)** *(measured locally)*:
  - **Cases Passed**: `99 / 104` (`95.2%`)
  - **Precision / Recall / F1**: `94.6%` precision · `100.0%` recall · `97.2%` F1
  - **Amount Accuracy**: `100.0%` · **Deadline Accuracy**: `100.0%`
  - **Prompt Injection Blocked Rate**: `100.0%`
  - **Deterministic False Positive Rate**: `29.4%` *(5 of 17 negative non-commitment edge cases caught by heuristic baseline; live Gemini semantic extraction resolves ambiguous phrasing)*
  - **Average Latency**: `0.41 ms / case`

---

## 4. Honest Integration Status Table

| Capability / Connector | Status | Details |
|---|---|---|
| Camera Receipt Capture, Local Redaction & Vision Extraction | **Fully implemented** | On-device Canvas blackout redaction + explicit cloud consent gate -> server-side Gemini multimodal extraction + AES-256-GCM encrypted Evidence Vault blob storage. |
| Voice Memo Recording & Transcription | **Fully implemented** | Live `MediaRecorder` / Web Speech + server-side `gemini-3.5-transcribe` + Gemini structured extraction. |
| Screenshot & PDF/Text Document Parsing | **Fully implemented** | Base64 MIME-validated upload with cloud consent gate -> Gemini extraction + SHA-256 duplicate detection. |
| Manual Text / WhatsApp / SMS Paste & Web Share Target | **Fully implemented** | Instant paste or OS Share Target (`?capture=shared`) with local PII/OTP redaction before AI processing. |
| Personal Commitment Graph & Delay Propagation | **Fully implemented** | Interactive SVG graph, 8 node types, 7 edge types, BFS cascade simulation, DFS cycle rejection. |
| Explainable Risk Engine & Human-in-the-Loop Verification | **Fully implemented** | 0–100 factor breakdown, partial fulfillment, payment matching (`canAutoResolve: false`), audit trail. |
| AI Action Center & Grounded Ledger Assistant | **Fully implemented** | Gemini-drafted follow-ups with mandatory user approval gate; ledger-grounded Q&A with clickable citations. |
| AI Evaluation Suite (104 Labelled Cases) | **Fully implemented** | Live deterministic 104-case runner + live Gemini extraction benchmark with real measured metrics. |
| Signed Accounts & Encrypted Local Persistence | **Fully implemented** | `scrypt` personal accounts + `HMAC-SHA256` signed sessions + atomic JSON metadata store + AES-256-GCM encrypted evidence blobs. |
| Gmail Integration | **Not connected (Demo Mode opt-in)** | Defaults to `Not connected`. Never reports `Connected` without a completed OAuth authorization token; explicit `Demo mode` simulation is available for testing. |
| Google Calendar Integration | **Not connected (Demo Mode opt-in)** | Defaults to `Not connected`. Never reports `Connected` without a completed OAuth authorization token; explicit `Demo mode` simulation links sample events to the Graph. |
| Android Notification Capture | **Future Roadmap / Starter Reference** | Interactive OTP-blocking Android Notification Simulator in Connectors + starter Kotlin `NotificationListenerService` reference code under `/android-companion/` (not yet a buildable Android Studio / Gradle project). |
| Direct WhatsApp API / Bank Auto-Sync / Auto-Send | **Not implemented** | Intentionally omitted for privacy and platform-policy compliance; user-approved manual/share workflows are used instead. |

---

## 5. Interactive Live Demo Journey

Click **Live Demo** in the header/sidebar to run one uninterrupted 4-step end-to-end journey:
1. **Capture & Locally Redact a Receipt**: Mask sensitive regions on-device if desired, then extract the `MetroTech Online Store` ₹3,499 return slip with Gemini Vision and save encrypted receipt evidence.
2. **Inspect Deterministic Deadline & Rules**: Review the extracted due date calculated by the strict calendar & regional business-day engine (skipping weekends and holidays) alongside explainable risk factors.
3. **Link & Reveal Downstream Consequences**: Jump directly to the Personal Commitment Graph with the Laptop Replacement delay cascade active across *Laptop availability → College project presentation → Academic submission & Online interview*.
4. **Import UPI Proof & Explicitly Confirm Closure**: Match a sample UPI credit against the overdue ₹2,499 refund (flagging `VERIFICATION_PENDING` without auto-closing), then click **Confirm Fulfillment** to transition to `RESOLVED` and increment **Confirmed Recovered Amount**.

---

## 6. Known Limitations & Production Roadmap
- **Multi-Device Cloud Database & Object Storage**: Currently persists metadata in `.data/pact-db.json` and encrypted binary blobs in `.data/evidence-blobs/`. For multi-node public deployment, migrate metadata to a managed database (Firestore or PostgreSQL) and encrypted blobs to Cloud Storage / S3.
- **Live OAuth Connectors**: Gmail and Google Calendar remain `Not connected` (or opt-in `Demo mode`) until full OAuth 2.0 token exchange and provider API fetching are configured.
- **Native Android Companion**: `/android-companion/` provides architecture notes and starter Kotlin classes only; a complete Gradle project and Play Store build are planned as future work.

