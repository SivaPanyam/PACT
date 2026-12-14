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

## 2. Architecture Overview

- **Frontend (React 19 + TypeScript + Tailwind CSS v4 + Vite PWA)**
  - Mobile-first 5-tab navigation (`Home`, `Commitments`, `Capture`, `Graph`, `Profile`) + 260px desktop sidebar across all 14 application views.
  - Installable PWA with Web Share Target (`share_target`), service worker caching, offline banner, and local cache fallback.
  - English (`en`) and Hindi (`hi`) interface localization + Light/Dark theme.
- **Backend (Express + TypeScript via `tsx server.ts`)**
  - **Gemini AI Client (`server/ai/geminiClient.ts`)**: Server-side `@google/genai` SDK using `gemini-4-hydrogen` (structured JSON commitment extraction, multimodal image/PDF parsing, grounded assistant Q&A, follow-up drafting, daily briefing) and `gemini-3.5-transcribe` (voice audio transcription).
  - **Deterministic Engines (`server/engines/`)**:
    - `temporal.ts`: Business-day arithmetic skipping weekends & Indian public holidays (`Asia/Kolkata`), plus conditional countdown gating (timers stay paused until triggering events are confirmed).
    - `stateMachine.ts`: Enforces valid transitions across all 11 lifecycle states (`CAPTURED` → `RESOLVED` / `DISPUTED` / `ARCHIVED`).
    - `risk.ts`: Explainable 0–100 heuristic priority score with contributing factors and explicit non-probability disclaimer.
    - `dependency.ts`: Builds the Personal Commitment Graph (8 node types, 7 edge types), prevents circular dependencies via DFS, and simulates downstream delay cascades via BFS.
    - `verification.ts`: SHA-256 duplicate evidence detection and payment-proof matching that strictly enforces `canAutoResolve: false`.
  - **Privacy & Security (`server/security/privacy.ts` & `server/middleware/authAndSecurity.ts`)**: Local redaction of OTPs, passwords, card numbers, PAN, and Aadhaar prior to AI calls; prompt-injection detection; 10 MB MIME validation; workspace Bearer isolation; and sliding-window rate limiting.
  - **Persistence (`server/database/store.ts`)**: Atomic server-side JSON store (`.data/pact-db.json`) isolated per workspace ID, with JSON export and permanent delete controls.

---

## 3. Honest Integration Status Table

| Capability / Connector | Status | Details |
|---|---|---|
| Camera Receipt Capture & Vision Extraction | **Fully implemented** | Live browser camera / image upload -> server-side Gemini multimodal extraction + Evidence Vault storage. |
| Voice Memo Recording & Transcription | **Fully implemented** | Live `MediaRecorder` / Web Speech + server-side `gemini-3.5-transcribe` + Gemini structured extraction. |
| Screenshot & PDF/Text Document Parsing | **Fully implemented** | Base64 MIME-validated upload -> Gemini extraction + SHA-256 duplicate detection. |
| Manual Text / WhatsApp / SMS Paste & Web Share Target | **Fully implemented** | Instant paste or OS Share Target (`?capture=shared`) with local privacy redaction. |
| Personal Commitment Graph & Delay Propagation | **Fully implemented** | Interactive SVG graph, 8 node types, 7 edge types, BFS cascade simulation, DFS cycle rejection. |
| Explainable Risk Engine & Human-in-the-Loop Verification | **Fully implemented** | 0–100 factor breakdown, partial fulfillment, payment matching (`canAutoResolve: false`), audit trail. |
| AI Action Center & Grounded Ledger Assistant | **Fully implemented** | Gemini-drafted follow-ups with mandatory user approval gate; ledger-grounded Q&A with clickable citations. |
| AI Evaluation Suite (104 Labelled Cases) | **Fully implemented** | Live deterministic 104-case runner + live Gemini extraction benchmark with real measured metrics. |
| Workspace Persistence & Offline Cache | **Fully implemented** | Atomic server-side local store (`.data/pact-db.json`) + offline browser cache. (Cloud Firestore optional/not provisioned.) |
| Gmail Integration | **Demo simulation / Requires configuration** | Interactive Demo Sync available in Connectors; live Gmail requires Google OAuth 2.0 client configuration. |
| Google Calendar Integration | **Demo simulation / Requires configuration** | Interactive Demo Sync links sample upcoming events to the Graph; live sync requires Calendar OAuth. |
| Android Notification Capture | **Native application required / Demo simulation** | Interactive OTP-blocking Android Notification Simulator in Connectors + Kotlin `NotificationListenerService` spec in `/android-companion/`. |
| Direct WhatsApp API / Bank Auto-Sync / Auto-Send | **Not implemented** | Intentionally omitted for privacy and platform-policy compliance; user-approved manual/share workflows are used instead. |

---

## 4. 3-Minute Guided Demo Script

Click **3-Min Demo** in the header/sidebar to walk through all 6 interactive live scenes:
1. **0:00 – 0:25 · The Problem**: Review the 8 realistic seeded commitments across refunds, warranty replacements, freelance payments, and deposits.
2. **0:25 – 1:00 · Camera Intelligence**: Run live Gemini Vision on the generated `MetroTech Online Store` ₹3,499 return slip PNG and save it with linked receipt evidence.
3. **1:00 – 1:30 · Voice Intelligence**: Extract a conditional landlord ₹15,000 security deposit ("within 7 days after key handover") with countdown gating.
4. **1:30 – 2:05 · Dependency Reasoning**: Jump to the Personal Commitment Graph with the Laptop Replacement delay cascade active across *Laptop availability → College project presentation → Academic submission & Online interview*.
5. **2:05 – 2:40 · Evidence Verification**: Match a sample UPI credit against the overdue ₹2,499 refund (flagging `VERIFICATION_PENDING` without auto-closing), then click **Confirm Fulfillment** to transition to `RESOLVED` and increment **Confirmed Recovered Amount**.
6. **2:40 – 3:00 · Future Vision**: Open Connectors to test the OTP-blocking Android Notification Simulator and inspect the Kotlin companion roadmap.

---

## 5. Known Limitations & Next Roadmap
- **Cloud Sync**: Currently uses workspace-isolated local server persistence (`.data/pact-db.json`). Multi-device cloud sync can be layered on with Firebase Auth + Firestore or Cloud SQL.
- **Native Mobile Companion**: Real OS notification listening requires compiling the Kotlin/Jetpack Compose companion under `/android-companion/`.
- **Live OAuth Connectors**: Gmail and Google Calendar currently run in transparent Demo Mode until OAuth client credentials are provisioned.
