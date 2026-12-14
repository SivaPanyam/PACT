import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {createServer as createViteServer} from 'vite';
import {
  AssistantChatSchema,
  CreateCommitmentSchema,
  CreateDependencySchema,
  GenerateActionSchema,
  PartialFulfillmentSchema,
  UpdateCommitmentSchema,
  VerifyCommitmentSchema,
} from './src/schemas/pact.ts';
import {CommitmentStatus, type ActionDraft, type Commitment, type EvidenceItem} from './src/types/pact.ts';
import {
  chatWithCommitmentAssistant,
  extractCommitmentsFromMedia,
  extractCommitmentsFromText,
  generateDailyBriefing,
  generateFollowUpAction,
  transcribeAudioWithGemini,
} from './server/ai/geminiClient.ts';
import {store} from './server/database/store.ts';
import {readEncryptedEvidenceBlob} from './server/database/blobStorage.ts';
import {
  buildPersonalCommitmentGraph,
  getDownstreamActivityLabelsForCommitment,
  wouldCreateCycle,
} from './server/engines/dependency.ts';
import {assessCommitmentRisk, HEURISTIC_RISK_DISCLAIMER} from './server/engines/risk.ts';
import {assertValidStatusTransition} from './server/engines/stateMachine.ts';
import {computeDeterministicDeadline, formatIsoDateInTimezone} from './server/engines/temporal.ts';
import {
  findDuplicateEvidence,
  findPotentialDuplicateCommitments,
  matchPaymentEvidence,
} from './server/engines/verification.ts';
import {
  clearSessionCookie,
  hashPassword,
  issueSessionToken,
  parseCookies,
  rateLimit,
  requireWorkspaceAuth,
  revokeSession,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyPassword,
  verifySessionToken,
  type PactRequest,
} from './server/middleware/authAndSecurity.ts';
import {
  ALLOWED_AUDIO_MIMES,
  ALLOWED_DOCUMENT_MIMES,
  ALLOWED_IMAGE_MIMES,
  evaluateLocalRelevance,
  hashContent,
  redactAndInspectText,
  validateBase64Payload,
} from './server/security/privacy.ts';
import {
  EVALUATION_DATASET,
  runDeterministicEvaluationSuite,
  runLiveGeminiEvaluationSample,
} from './evaluations/dataset.ts';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '15mb'}));

  // Public Health endpoint
  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    );
    res.json({
      status: 'ok',
      service: 'PACT — Personal AI Commitment Tracker',
      timestamp: new Date().toISOString(),
      capabilities: {
        geminiApiConfigured: geminiConfigured,
        localPersistence: true,
        encryptedBlobStorage: true,
        signedSessions: true,
        gmailOAuthConfigured: false,
        calendarOAuthConfigured: false,
      },
    });
  });

  // --- AUTHENTICATION & SIGNED SESSION ENDPOINTS (Public) ---
  app.post('/api/auth/guest', rateLimit(20, 60_000), (req, res) => {
    const loadDemo = Boolean(req.body?.loadDemo);
    const guestUserId = `guest_${crypto.randomBytes(10).toString('hex')}`;
    const user = store.ensureUser(guestUserId, true, 'Guest Demo Workspace');
    if (loadDemo) {
      store.loadDemoDataForUser(guestUserId, false);
    }
    const {token, expiresAt} = issueSessionToken(guestUserId, true);
    setSessionCookie(res, token, true);
    res.status(201).json({token, expiresAt, user, isGuest: true});
  });

  app.post('/api/auth/register', rateLimit(15, 60_000), (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({error: 'Please enter a valid email address.'});
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({error: 'Password must be at least 8 characters long.'});
      return;
    }
    if (store.findAccountByEmail(email)) {
      res.status(409).json({error: 'An account with this email already exists. Please sign in instead.'});
      return;
    }

    const passwordHash = hashPassword(password);
    const account = store.createAccount({
      email,
      displayName: displayName || email.split('@')[0],
      passwordHash,
    });
    const user = store.getUser(account.userId)!;
    const {token, expiresAt} = issueSessionToken(account.userId, false);
    setSessionCookie(res, token, false);
    res.status(201).json({token, expiresAt, user, isGuest: false});
  });

  app.post('/api/auth/login', rateLimit(20, 60_000), (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const account = store.findAccountByEmail(email);
    if (!account || !verifyPassword(password, account.passwordHash)) {
      res.status(401).json({error: 'Invalid email or password.'});
      return;
    }

    const user = store.ensureUser(account.userId, false, account.displayName);
    const {token, expiresAt} = issueSessionToken(account.userId, false);
    setSessionCookie(res, token, false);
    res.json({token, expiresAt, user, isGuest: false});
  });

  app.get('/api/auth/me', (req, res) => {
    const authHeader = req.headers.authorization;
    let token = '';
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      token = parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME] || '';
    }
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({authenticated: false});
      return;
    }
    const user = store.ensureUser(session.userId, session.isGuest);
    res.json({authenticated: true, token, user, isGuest: session.isGuest});
  });

  app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    let token = '';
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      token = parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME] || '';
    }
    const session = verifySessionToken(token);
    if (session) {
      revokeSession(session.sessionId);
    }
    clearSessionCookie(res);
    res.json({loggedOut: true});
  });

  // Protect all other /api/* routes with verified server-signed session auth
  const api = express.Router();
  api.use(requireWorkspaceAuth);

  // User Profile & Preferences
  api.get('/user/profile', (req: PactRequest, res) => {
    const user = store.ensureUser(req.pactUserId!, Boolean(req.pactIsGuest));
    res.json({user});
  });

  api.patch('/user/profile', (req: PactRequest, res) => {
    const user = store.updateUserPreferences(req.pactUserId!, req.body ?? {});
    res.json({user});
  });

  api.get('/user/export', (req: PactRequest, res) => {
    const bundle = store.exportUserBundle(req.pactUserId!);
    res.json(bundle);
  });

  api.delete('/user/data', (req: PactRequest, res) => {
    const deleteProfile = req.query.deleteProfile === 'true';
    store.clearUserRecords(req.pactUserId!, deleteProfile);
    res.json({deleted: true, message: 'All workspace records permanently deleted.'});
  });

  // Demo Dataset endpoints (explicit user action only; isolated per workspace)
  api.post('/demo/load', (req: PactRequest, res) => {
    const replaceExisting = Boolean(req.body?.replaceExisting);
    store.loadDemoDataForUser(req.pactUserId!, replaceExisting);
    res.json({
      loaded: true,
      commitments: store.getCommitments(req.pactUserId!),
      evidenceCount: store.getEvidence(req.pactUserId!).length,
    });
  });

  api.post('/demo/reset', (req: PactRequest, res) => {
    store.loadDemoDataForUser(req.pactUserId!, true);
    res.json({reset: true, commitments: store.getCommitments(req.pactUserId!)});
  });

  // --- CAPTURE PIPELINE ENDPOINTS (Real Gemini AI) ---
  api.post('/capture/text', rateLimit(30, 60_000), async (req: PactRequest, res) => {
    try {
      const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
      const sourceType = req.body?.sourceType || 'text';
      if (!rawText.trim()) {
        res.status(400).json({error: 'Please enter or paste text to analyze.'});
        return;
      }

      const user = store.ensureUser(req.pactUserId!, Boolean(req.pactIsGuest));
      if (!user.preferences.aiProcessingConsent) {
        res.status(403).json({
          error: 'AI processing consent is turned off in Settings > Privacy. Enable it to extract commitments.',
        });
        return;
      }

      const inspection = redactAndInspectText(rawText);
      const relevance = evaluateLocalRelevance(inspection.sanitizedText);
      const evidenceHash = hashContent(inspection.sanitizedText);

      if (!relevance.relevant) {
        res.json({
          contains_commitment: false,
          commitments: [],
          extractedText: inspection.sanitizedText,
          redactionSummary: inspection.redactions,
          relevancePassed: false,
          relevanceReason: relevance.reason,
          duplicateWarnings: [],
          modelIdentifier: 'local-relevance-filter',
          latencyMs: 2,
          evidenceHash,
        });
        return;
      }

      const todayIso = formatIsoDateInTimezone(new Date(), user.preferences.timezone);
      const extraction = await extractCommitmentsFromText({
        text: inspection.sanitizedText,
        sourceType,
        todayIso,
        timezone: user.preferences.timezone,
        requestId: req.pactRequestId,
      });

      // Deterministic deadline resolution + duplicate checks
      const existing = store.getCommitments(req.pactUserId!);
      const duplicateWarnings: Array<{
        draftIndex: number;
        existingCommitmentId: string;
        existingTitle: string;
        reason: string;
      }> = [];

      const enriched = extraction.commitments.map((draft, idx) => {
        const computed = computeDeterministicDeadline({
          explicitDeadline: draft.deadline,
          commitmentDate: draft.commitment_date ?? todayIso,
          rule: draft.deadline_rule,
          timezone: user.preferences.timezone,
        });
        const dupes = findPotentialDuplicateCommitments(existing, draft);
        for (const d of dupes) {
          duplicateWarnings.push({draftIndex: idx, ...d});
        }
        return {
          ...draft,
          deadline: computed.resolvedDeadline,
          extraction_explanation:
            draft.extraction_explanation || computed.explanation,
          missing_information: computed.awaitingTrigger
            ? Array.from(new Set([...draft.missing_information, `Trigger not yet confirmed: ${draft.deadline_rule?.trigger}`]))
            : draft.missing_information,
        };
      });

      res.json({
        contains_commitment: extraction.contains_commitment,
        commitments: enriched,
        extractedText: inspection.sanitizedText,
        redactionSummary: inspection.redactions,
        relevancePassed: true,
        relevanceReason: relevance.reason,
        duplicateWarnings,
        modelIdentifier: extraction.modelIdentifier,
        latencyMs: extraction.latencyMs,
        evidenceHash,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini extraction failed.';
      res.status(502).json({error: msg});
    }
  });

  api.post('/capture/image', rateLimit(20, 60_000), async (req: PactRequest, res) => {
    try {
      const {dataUrl, mimeType, sourceType = 'screenshot', contextHint} = req.body ?? {};
      if (typeof dataUrl !== 'string' || typeof mimeType !== 'string') {
        res.status(400).json({error: 'Image payload (dataUrl and mimeType) is required.'});
        return;
      }

      const user = store.ensureUser(req.pactUserId!, Boolean(req.pactIsGuest));
      if (!user.preferences.aiProcessingConsent) {
        res.status(403).json({error: 'AI processing consent is disabled in Settings.'});
        return;
      }
      if (req.body?.cloudMediaConsent === false) {
        res.status(403).json({
          error: 'Explicit consent is required before sending images to Gemini cloud vision.',
        });
        return;
      }

      const validated = validateBase64Payload(dataUrl, mimeType, ALLOWED_IMAGE_MIMES);
      if (!validated.ok) {
        res.status(400).json({error: validated.error});
        return;
      }

      const todayIso = formatIsoDateInTimezone(new Date(), user.preferences.timezone);
      const extraction = await extractCommitmentsFromMedia({
        base64Data: validated.cleanBase64,
        mimeType: mimeType.split(';')[0].trim(),
        sourceType,
        contextHint,
        todayIso,
        timezone: user.preferences.timezone,
        requestId: req.pactRequestId,
      });

      const existing = store.getCommitments(req.pactUserId!);
      const duplicateWarnings: Array<{
        draftIndex: number;
        existingCommitmentId: string;
        existingTitle: string;
        reason: string;
      }> = [];

      const enriched = extraction.commitments.map((draft, idx) => {
        const computed = computeDeterministicDeadline({
          explicitDeadline: draft.deadline,
          commitmentDate: draft.commitment_date ?? todayIso,
          rule: draft.deadline_rule,
          timezone: user.preferences.timezone,
        });
        for (const d of findPotentialDuplicateCommitments(existing, draft)) {
          duplicateWarnings.push({draftIndex: idx, ...d});
        }
        return {...draft, deadline: computed.resolvedDeadline};
      });

      res.json({
        contains_commitment: extraction.contains_commitment,
        commitments: enriched,
        extractedText: extraction.extractedText,
        redactionSummary: redactAndInspectText(extraction.extractedText).redactions,
        relevancePassed: true,
        relevanceReason: 'Processed via Gemini multimodal vision extraction.',
        duplicateWarnings,
        modelIdentifier: extraction.modelIdentifier,
        latencyMs: extraction.latencyMs,
        evidenceHash: hashContent(validated.cleanBase64),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image extraction failed.';
      res.status(502).json({error: msg});
    }
  });

  api.post('/capture/document', rateLimit(20, 60_000), async (req: PactRequest, res) => {
    try {
      const {dataUrl, mimeType, textContent, fileName} = req.body ?? {};
      const user = store.ensureUser(req.pactUserId!, Boolean(req.pactIsGuest));
      if (!user.preferences.aiProcessingConsent) {
        res.status(403).json({error: 'AI processing consent is disabled in Settings.'});
        return;
      }

      const todayIso = formatIsoDateInTimezone(new Date(), user.preferences.timezone);

      if (mimeType === 'text/plain' && typeof textContent === 'string') {
        const inspection = redactAndInspectText(textContent);
        const extraction = await extractCommitmentsFromText({
          text: inspection.sanitizedText,
          sourceType: 'document',
          todayIso,
          timezone: user.preferences.timezone,
          requestId: req.pactRequestId,
        });
        res.json({
          contains_commitment: extraction.contains_commitment,
          commitments: extraction.commitments,
          extractedText: inspection.sanitizedText,
          redactionSummary: inspection.redactions,
          relevancePassed: true,
          relevanceReason: `Parsed text document ${fileName ?? ''}`,
          duplicateWarnings: [],
          modelIdentifier: extraction.modelIdentifier,
          latencyMs: extraction.latencyMs,
          evidenceHash: hashContent(inspection.sanitizedText),
        });
        return;
      }

      if (typeof dataUrl !== 'string' || typeof mimeType !== 'string') {
        res.status(400).json({error: 'Document payload (dataUrl and mimeType) is required.'});
        return;
      }
      if (req.body?.cloudMediaConsent === false) {
        res.status(403).json({
          error: 'Explicit consent is required before sending documents to Gemini cloud AI.',
        });
        return;
      }

      const validated = validateBase64Payload(dataUrl, mimeType, ALLOWED_DOCUMENT_MIMES);
      if (!validated.ok) {
        res.status(400).json({error: validated.error});
        return;
      }

      const extraction = await extractCommitmentsFromMedia({
        base64Data: validated.cleanBase64,
        mimeType: mimeType.split(';')[0].trim(),
        sourceType: 'document',
        contextHint: fileName ? `Document filename: ${fileName}` : undefined,
        todayIso,
        timezone: user.preferences.timezone,
        requestId: req.pactRequestId,
      });

      const existing = store.getCommitments(req.pactUserId!);
      const duplicateWarnings: Array<{
        draftIndex: number;
        existingCommitmentId: string;
        existingTitle: string;
        reason: string;
      }> = [];
      const enriched = extraction.commitments.map((draft, idx) => {
        const computed = computeDeterministicDeadline({
          explicitDeadline: draft.deadline,
          commitmentDate: draft.commitment_date ?? todayIso,
          rule: draft.deadline_rule,
          timezone: user.preferences.timezone,
        });
        for (const d of findPotentialDuplicateCommitments(existing, draft)) {
          duplicateWarnings.push({draftIndex: idx, ...d});
        }
        return {...draft, deadline: computed.resolvedDeadline};
      });

      res.json({
        contains_commitment: extraction.contains_commitment,
        commitments: enriched,
        extractedText: extraction.extractedText,
        redactionSummary: [],
        relevancePassed: true,
        relevanceReason: 'Processed via Gemini multimodal document understanding.',
        duplicateWarnings,
        modelIdentifier: extraction.modelIdentifier,
        latencyMs: extraction.latencyMs,
        evidenceHash: hashContent(validated.cleanBase64),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document extraction failed.';
      res.status(502).json({error: msg});
    }
  });

  api.post('/capture/audio', rateLimit(20, 60_000), async (req: PactRequest, res) => {
    try {
      const {dataUrl, mimeType, transcript: providedTranscript} = req.body ?? {};
      const user = store.ensureUser(req.pactUserId!, Boolean(req.pactIsGuest));
      if (!user.preferences.aiProcessingConsent) {
        res.status(403).json({error: 'AI processing consent is disabled in Settings.'});
        return;
      }

      let transcript = typeof providedTranscript === 'string' ? providedTranscript.trim() : '';
      let transcribeLatency = 0;

      if (!transcript) {
        if (typeof dataUrl !== 'string' || typeof mimeType !== 'string') {
          res.status(400).json({error: 'Provide recorded audio (dataUrl + mimeType) or a transcript.'});
          return;
        }
        const validated = validateBase64Payload(dataUrl, mimeType, ALLOWED_AUDIO_MIMES);
        if (!validated.ok) {
          res.status(400).json({error: validated.error});
          return;
        }
        const tResult = await transcribeAudioWithGemini({
          base64Audio: validated.cleanBase64,
          mimeType: mimeType.split(';')[0].trim(),
          requestId: req.pactRequestId,
        });
        transcript = tResult.transcript;
        transcribeLatency = tResult.latencyMs;
      }

      const inspection = redactAndInspectText(transcript);
      const todayIso = formatIsoDateInTimezone(new Date(), user.preferences.timezone);
      const extraction = await extractCommitmentsFromText({
        text: inspection.sanitizedText,
        sourceType: 'voice',
        todayIso,
        timezone: user.preferences.timezone,
        requestId: req.pactRequestId,
      });

      const enriched = extraction.commitments.map((draft) => {
        const computed = computeDeterministicDeadline({
          explicitDeadline: draft.deadline,
          commitmentDate: draft.commitment_date ?? todayIso,
          rule: draft.deadline_rule,
          timezone: user.preferences.timezone,
        });
        return {...draft, deadline: computed.resolvedDeadline};
      });

      res.json({
        contains_commitment: extraction.contains_commitment,
        commitments: enriched,
        extractedText: inspection.sanitizedText,
        redactionSummary: inspection.redactions,
        relevancePassed: true,
        relevanceReason: 'Transcribed voice recording and extracted commitment with Gemini.',
        duplicateWarnings: [],
        modelIdentifier: `${extraction.modelIdentifier}`,
        latencyMs: transcribeLatency + extraction.latencyMs,
        evidenceHash: hashContent(inspection.sanitizedText),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Audio extraction failed.';
      res.status(502).json({error: msg});
    }
  });

  // --- COMMITMENT LEDGER & LIFECYCLE ENDPOINTS ---
  api.get('/commitments', (req: PactRequest, res) => {
    const list = store.recalculateUserRisks(req.pactUserId!);
    const evidence = store.getEvidence(req.pactUserId!);
    const enriched = list.map((c) => ({
      ...c,
      evidenceCount: evidence.filter((e) => e.commitmentId === c.id).length,
    }));
    res.json({commitments: enriched});
  });

  api.post('/commitments', (req: PactRequest, res) => {
    const parsed = CreateCommitmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid commitment payload.', details: parsed.error.flatten()});
      return;
    }

    const user = store.ensureUser(req.pactUserId!, Boolean(req.pactIsGuest));
    const input = parsed.data;
    const nowIso = new Date().toISOString();
    const todayIso = formatIsoDateInTimezone(new Date(), user.preferences.timezone);
    const id = `cm-${crypto.randomUUID().slice(0, 10)}`;

    const computedDeadline = computeDeterministicDeadline({
      explicitDeadline: input.deadline,
      commitmentDate: input.commitmentDate ?? todayIso,
      rule: input.deadlineRule,
      timezone: user.preferences.timezone,
    });

    const record: Commitment = {
      id,
      userId: req.pactUserId!,
      title: input.title,
      category: input.category,
      responsibleParty: input.responsibleParty,
      beneficiary: input.beneficiary,
      expectedOutcome: input.expectedOutcome,
      amount: input.amount ?? null,
      fulfilledAmount: 0,
      currency: input.currency || 'INR',
      commitmentDate: input.commitmentDate || todayIso,
      deadline: computedDeadline.resolvedDeadline,
      deadlineRule: input.deadlineRule ?? null,
      conditions: input.conditions,
      status: input.status,
      priority: input.priority,
      riskScore: 0,
      riskCategory: 'Low',
      riskFactors: [],
      extractionConfidence: input.extractionConfidence,
      extractionExplanation: input.extractionExplanation,
      evidenceExcerpt: input.evidenceExcerpt,
      sourceType: input.sourceType,
      missingInformation: input.missingInformation,
      recommendedNextAction: input.recommendedNextAction,
      isDemo: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      resolvedAt: null,
    };

    store.addCommitment(record);

    // Attach initial evidence item if supplied
    if (input.evidencePayload) {
      const contentHash = hashContent(
        input.evidencePayload.dataUrl || input.evidencePayload.extractedText || input.evidencePayload.evidenceExcerpt,
      );
      const existingDup = findDuplicateEvidence(store.getEvidence(req.pactUserId!), contentHash);
      if (!existingDup) {
        const ev: EvidenceItem = {
          id: `ev-${crypto.randomUUID().slice(0, 10)}`,
          userId: req.pactUserId!,
          commitmentId: id,
          sourceType: input.evidencePayload.sourceType,
          sourceReference: input.evidencePayload.sourceReference,
          fileName: input.evidencePayload.fileName ?? null,
          mimeType: input.evidencePayload.mimeType ?? null,
          dataUrl: input.evidencePayload.dataUrl ?? null,
          extractedText: input.evidencePayload.extractedText,
          evidenceExcerpt: input.evidencePayload.evidenceExcerpt,
          capturedAt: nowIso,
          contentHash,
          pageReference: input.evidencePayload.pageReference ?? null,
          isDemo: false,
        };
        store.addEvidence(ev);
      }
    }

    store.addEvent({
      id: `evt-${crypto.randomUUID().slice(0, 10)}`,
      userId: req.pactUserId!,
      commitmentId: id,
      eventType: 'CREATED',
      previousValue: null,
      newValue: record.status,
      note: `Commitment created from ${record.sourceType} capture.`,
      timestamp: nowIso,
    });

    const refreshed = store.getCommitmentById(req.pactUserId!, id)!;
    res.status(201).json({commitment: refreshed});
  });

  api.get('/commitments/:id', (req: PactRequest, res) => {
    const id = String(req.params.id);
    store.recalculateUserRisks(req.pactUserId!);
    const commitment = store.getCommitmentById(req.pactUserId!, id);
    if (!commitment) {
      res.status(404).json({error: 'Commitment not found.'});
      return;
    }
    const evidence = store.getEvidence(req.pactUserId!).filter((e) => e.commitmentId === id);
    const timeline = store.getEvents(req.pactUserId!, id);
    const downstream = getDownstreamActivityLabelsForCommitment(
      id,
      store.getDependencies(req.pactUserId!),
      store.getCustomNodes(req.pactUserId!),
      store.getCommitments(req.pactUserId!),
    );
    const actions = store.getActions(req.pactUserId!).filter((a) => a.commitmentId === id);
    res.json({commitment, evidence, timeline, downstreamActivities: downstream, actions});
  });

  api.patch('/commitments/:id', (req: PactRequest, res) => {
    const id = String(req.params.id);
    const commitment = store.getCommitmentById(req.pactUserId!, id);
    if (!commitment) {
      res.status(404).json({error: 'Commitment not found.'});
      return;
    }

    const parsed = UpdateCommitmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid update payload.', details: parsed.error.flatten()});
      return;
    }

    const data = parsed.data;
    const nowIso = new Date().toISOString();

    if (data.status && data.status !== commitment.status) {
      try {
        assertValidStatusTransition(commitment.status, data.status);
      } catch (err) {
        res.status(400).json({error: err instanceof Error ? err.message : 'Invalid state transition.'});
        return;
      }
      store.addEvent({
        id: `evt-${crypto.randomUUID().slice(0, 10)}`,
        userId: req.pactUserId!,
        commitmentId: id,
        eventType: 'STATUS_CHANGED',
        previousValue: commitment.status,
        newValue: data.status,
        note: data.note,
        timestamp: nowIso,
      });
      commitment.status = data.status;
      if (data.status === CommitmentStatus.RESOLVED) {
        commitment.resolvedAt = nowIso;
        if (commitment.amount !== null) {
          commitment.fulfilledAmount = commitment.amount;
        }
      }
    }

    if (data.deadline !== undefined && data.deadline !== commitment.deadline) {
      store.addEvent({
        id: `evt-${crypto.randomUUID().slice(0, 10)}`,
        userId: req.pactUserId!,
        commitmentId: id,
        eventType: 'DEADLINE_REVISED',
        previousValue: commitment.deadline,
        newValue: data.deadline,
        note: data.note || 'Deadline updated by user (previous deadline preserved).',
        timestamp: nowIso,
      });
      commitment.deadline = data.deadline;
    }

    if (data.title !== undefined) commitment.title = data.title;
    if (data.category !== undefined) commitment.category = data.category;
    if (data.responsibleParty !== undefined) commitment.responsibleParty = data.responsibleParty;
    if (data.beneficiary !== undefined) commitment.beneficiary = data.beneficiary;
    if (data.expectedOutcome !== undefined) commitment.expectedOutcome = data.expectedOutcome;
    if (data.amount !== undefined) commitment.amount = data.amount;
    if (data.currency !== undefined) commitment.currency = data.currency;
    if (data.deadlineRule !== undefined) commitment.deadlineRule = data.deadlineRule;
    if (data.conditions !== undefined) commitment.conditions = data.conditions;
    if (data.priority !== undefined) commitment.priority = data.priority;
    if (data.recommendedNextAction !== undefined) commitment.recommendedNextAction = data.recommendedNextAction;
    commitment.updatedAt = nowIso;

    store.recalculateUserRisks(req.pactUserId!);
    res.json({commitment: store.getCommitmentById(req.pactUserId!, id)});
  });

  api.delete('/commitments/:id', (req: PactRequest, res) => {
    const deleted = store.deleteCommitment(req.pactUserId!, String(req.params.id));
    if (!deleted) {
      res.status(404).json({error: 'Commitment not found.'});
      return;
    }
    res.json({deleted: true});
  });

  api.post('/commitments/:id/confirm', (req: PactRequest, res) => {
    const id = String(req.params.id);
    const commitment = store.getCommitmentById(req.pactUserId!, id);
    if (!commitment) {
      res.status(404).json({error: 'Commitment not found.'});
      return;
    }
    const prev = commitment.status;
    try {
      assertValidStatusTransition(prev, CommitmentStatus.RESOLVED);
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Cannot resolve commitment.'});
      return;
    }
    const nowIso = new Date().toISOString();
    commitment.status = CommitmentStatus.RESOLVED;
    commitment.resolvedAt = nowIso;
    if (commitment.amount !== null) {
      commitment.fulfilledAmount = commitment.amount;
    }
    commitment.updatedAt = nowIso;

    store.addEvent({
      id: `evt-${crypto.randomUUID().slice(0, 10)}`,
      userId: req.pactUserId!,
      commitmentId: id,
      eventType: 'FULFILLMENT_CONFIRMED',
      previousValue: prev,
      newValue: CommitmentStatus.RESOLVED,
      note: req.body?.note || 'Fulfillment explicitly verified and confirmed by user.',
      timestamp: nowIso,
    });

    store.recalculateUserRisks(req.pactUserId!);
    res.json({commitment: store.getCommitmentById(req.pactUserId!, id)});
  });

  api.post('/commitments/:id/verify', (req: PactRequest, res) => {
    const id = String(req.params.id);
    const commitment = store.getCommitmentById(req.pactUserId!, id);
    if (!commitment) {
      res.status(404).json({error: 'Commitment not found.'});
      return;
    }

    const parsed = VerifyCommitmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid verification payload.'});
      return;
    }

    const input = parsed.data;
    const nowIso = new Date().toISOString();
    const evidenceText = input.evidenceText || '';

    const match = matchPaymentEvidence(
      commitment,
      evidenceText,
      input.detectedAmount,
      input.transactionRef,
    );

    let createdEvidence: EvidenceItem | null = null;
    if (evidenceText.trim()) {
      const contentHash = hashContent(evidenceText + (input.transactionRef ?? ''));
      const dup = findDuplicateEvidence(store.getEvidence(req.pactUserId!), contentHash);
      if (!dup) {
        createdEvidence = {
          id: `ev-${crypto.randomUUID().slice(0, 10)}`,
          userId: req.pactUserId!,
          commitmentId: id,
          sourceType: 'payment_evidence',
          sourceReference: input.sourceReference || 'Payment Verification Proof',
          extractedText: redactAndInspectText(evidenceText).sanitizedText,
          evidenceExcerpt: redactAndInspectText(evidenceText).sanitizedText.slice(0, 280),
          capturedAt: nowIso,
          contentHash,
          transactionRef: match.extractedRef,
          detectedAmount: match.extractedAmount,
          isDemo: commitment.isDemo,
        };
        store.addEvidence(createdEvidence);
      }
    }

    const prevStatus = commitment.status;
    // Always move to VERIFICATION_PENDING first unless user explicitly ticked confirmResolution
    const nextStatus = input.confirmResolution
      ? CommitmentStatus.RESOLVED
      : CommitmentStatus.VERIFICATION_PENDING;

    try {
      assertValidStatusTransition(prevStatus, nextStatus);
      commitment.status = nextStatus;
      if (nextStatus === CommitmentStatus.RESOLVED) {
        commitment.resolvedAt = nowIso;
        if (commitment.amount !== null) {
          commitment.fulfilledAmount = commitment.amount;
        }
      }
      commitment.updatedAt = nowIso;

      store.addEvent({
        id: `evt-${crypto.randomUUID().slice(0, 10)}`,
        userId: req.pactUserId!,
        commitmentId: id,
        eventType: nextStatus === CommitmentStatus.RESOLVED ? 'FULFILLMENT_CONFIRMED' : 'VERIFICATION_SUBMITTED',
        previousValue: prevStatus,
        newValue: nextStatus,
        note: `Payment/fulfillment proof recorded (match score ${match.matchScore}/100).${
          match.extractedRef ? ` Ref: ${match.extractedRef}.` : ''
        }`,
        timestamp: nowIso,
      });
    } catch {
      // Keep current status if already resolved
    }

    store.recalculateUserRisks(req.pactUserId!);
    res.json({
      commitment: store.getCommitmentById(req.pactUserId!, id),
      match,
      evidence: createdEvidence,
    });
  });

  api.post('/commitments/:id/partial-fulfillment', (req: PactRequest, res) => {
    const id = String(req.params.id);
    const commitment = store.getCommitmentById(req.pactUserId!, id);
    if (!commitment) {
      res.status(404).json({error: 'Commitment not found.'});
      return;
    }

    const parsed = PartialFulfillmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Provide a positive amount received.'});
      return;
    }

    const {amountReceived, note, transactionRef} = parsed.data;
    const prevAmount = commitment.fulfilledAmount || 0;
    const nextAmount = prevAmount + amountReceived;
    const nowIso = new Date().toISOString();

    commitment.fulfilledAmount =
      commitment.amount !== null ? Math.min(commitment.amount, nextAmount) : nextAmount;

    if (commitment.amount !== null && commitment.fulfilledAmount >= commitment.amount) {
      // Move to VERIFICATION_PENDING rather than auto-resolving without explicit confirmation
      commitment.status = CommitmentStatus.VERIFICATION_PENDING;
    } else {
      commitment.status = CommitmentStatus.PARTIALLY_FULFILLED;
    }
    commitment.updatedAt = nowIso;

    store.addEvent({
      id: `evt-${crypto.randomUUID().slice(0, 10)}`,
      userId: req.pactUserId!,
      commitmentId: id,
      eventType: 'PARTIAL_FULFILLMENT',
      previousValue: String(prevAmount),
      newValue: String(commitment.fulfilledAmount),
      note:
        note ||
        `Recorded ₹${amountReceived.toLocaleString('en-IN')} received${transactionRef ? ` (Ref: ${transactionRef})` : ''}.`,
      timestamp: nowIso,
    });

    store.recalculateUserRisks(req.pactUserId!);
    res.json({commitment: store.getCommitmentById(req.pactUserId!, id)});
  });

  api.get('/commitments/:id/timeline', (req: PactRequest, res) => {
    const id = String(req.params.id);
    const commitment = store.getCommitmentById(req.pactUserId!, id);
    if (!commitment) {
      res.status(404).json({error: 'Commitment not found.'});
      return;
    }
    res.json({timeline: store.getEvents(req.pactUserId!, id)});
  });

  // --- EVIDENCE VAULT ENDPOINTS ---
  api.get('/evidence', (req: PactRequest, res) => {
    res.json({evidence: store.getEvidence(req.pactUserId!)});
  });

  api.post('/evidence', (req: PactRequest, res) => {
    const body = req.body ?? {};
    const extractedText = redactAndInspectText(String(body.extractedText || body.evidenceExcerpt || '')).sanitizedText;
    if (!extractedText && !body.dataUrl) {
      res.status(400).json({error: 'Evidence text or file content is required.'});
      return;
    }

    const contentHash = hashContent(String(body.dataUrl || extractedText));
    const duplicate = findDuplicateEvidence(store.getEvidence(req.pactUserId!), contentHash);
    if (duplicate) {
      res.status(409).json({
        error: 'Duplicate evidence detected in your Evidence Vault.',
        duplicateId: duplicate.id,
      });
      return;
    }

    const ev: EvidenceItem = {
      id: `ev-${crypto.randomUUID().slice(0, 10)}`,
      userId: req.pactUserId!,
      commitmentId: body.commitmentId || null,
      sourceType: body.sourceType || 'text',
      sourceReference: String(body.sourceReference || 'Uploaded Evidence').slice(0, 200),
      fileName: body.fileName || null,
      mimeType: body.mimeType || null,
      dataUrl: typeof body.dataUrl === 'string' && body.dataUrl.length < 12_000_000 ? body.dataUrl : null,
      extractedText,
      evidenceExcerpt: String(body.evidenceExcerpt || extractedText).slice(0, 400),
      capturedAt: new Date().toISOString(),
      contentHash,
      pageReference: body.pageReference || null,
      transactionRef: body.transactionRef || null,
      detectedAmount: typeof body.detectedAmount === 'number' ? body.detectedAmount : null,
      isDemo: false,
    };

    const saved = store.addEvidence(ev);
    res.status(201).json({evidence: saved});
  });

  // Ownership-verified decrypted evidence media download / preview stream
  api.get('/evidence/:id/media', (req: PactRequest, res) => {
    const item = store.getEvidenceById(req.pactUserId!, String(req.params.id));
    if (!item || !item.blobId) {
      res.status(404).json({error: 'Encrypted evidence media not found.'});
      return;
    }
    const buffer = readEncryptedEvidenceBlob(req.pactUserId!, item.blobId);
    if (!buffer) {
      res.status(404).json({error: 'Evidence media file missing on storage.'});
      return;
    }
    res.setHeader('Content-Type', item.mimeType || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  });

  api.patch('/evidence/:id/link', (req: PactRequest, res) => {
    const updated = store.linkEvidence(
      req.pactUserId!,
      String(req.params.id),
      req.body?.commitmentId ?? null,
    );
    if (!updated) {
      res.status(404).json({error: 'Evidence or target commitment not found.'});
      return;
    }
    res.json({evidence: updated});
  });

  api.delete('/evidence/:id', (req: PactRequest, res) => {
    const ok = store.deleteEvidence(req.pactUserId!, String(req.params.id));
    if (!ok) {
      res.status(404).json({error: 'Evidence not found.'});
      return;
    }
    res.json({deleted: true});
  });

  // --- PERSONAL COMMITMENT GRAPH ENDPOINTS ---
  api.get('/graph', (req: PactRequest, res) => {
    const simulateDelayId =
      typeof req.query.simulateDelayId === 'string' ? req.query.simulateDelayId : null;
    const graph = buildPersonalCommitmentGraph({
      commitments: store.recalculateUserRisks(req.pactUserId!),
      evidence: store.getEvidence(req.pactUserId!),
      customNodes: store.getCustomNodes(req.pactUserId!),
      dependencies: store.getDependencies(req.pactUserId!),
      simulateDelayId,
    });
    res.json(graph);
  });

  api.post('/graph/dependencies', (req: PactRequest, res) => {
    const parsed = CreateDependencySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid dependency payload.', details: parsed.error.flatten()});
      return;
    }

    const input = parsed.data;
    let targetNodeId = input.targetNodeId;
    const nowIso = new Date().toISOString();

    if (input.newTargetNode) {
      targetNodeId = `node-${crypto.randomUUID().slice(0, 8)}`;
      store.addCustomNode({
        id: targetNodeId,
        userId: req.pactUserId!,
        type: input.newTargetNode.type,
        label: input.newTargetNode.label,
        subtitle: input.newTargetNode.subtitle || input.newTargetNode.type,
        date: input.newTargetNode.date ?? null,
        isDemo: false,
        createdAt: nowIso,
      });
    }

    const existingEdges = store.getDependencies(req.pactUserId!);
    if (wouldCreateCycle(existingEdges, input.sourceNodeId, targetNodeId)) {
      res.status(400).json({
        error: 'Circular dependency detected. Adding this edge would create a cycle in your Commitment Graph.',
      });
      return;
    }

    const edge = {
      id: `dep-${crypto.randomUUID().slice(0, 10)}`,
      userId: req.pactUserId!,
      sourceNodeId: input.sourceNodeId,
      targetNodeId,
      relationshipType: input.relationshipType,
      confirmedByUser: input.confirmedByUser,
      isDemo: false,
      createdAt: nowIso,
    };
    store.addDependency(edge);
    res.status(201).json({dependency: edge});
  });

  api.delete('/graph/dependencies/:id', (req: PactRequest, res) => {
    const ok = store.deleteDependency(req.pactUserId!, String(req.params.id));
    if (!ok) {
      res.status(404).json({error: 'Dependency not found.'});
      return;
    }
    res.json({deleted: true});
  });

  // --- RISK INTELLIGENCE ENDPOINTS ---
  api.get('/risks', (req: PactRequest, res) => {
    const user = store.ensureUser(req.pactUserId!, Boolean(req.pactIsGuest));
    const commitments = store.recalculateUserRisks(req.pactUserId!);
    const evidence = store.getEvidence(req.pactUserId!);
    const deps = store.getDependencies(req.pactUserId!);
    const customNodes = store.getCustomNodes(req.pactUserId!);

    const assessments = commitments.map((c) => {
      const downstream = getDownstreamActivityLabelsForCommitment(c.id, deps, customNodes, commitments);
      return {
        commitment: c,
        assessment: assessCommitmentRisk({
          commitment: c,
          evidenceList: evidence,
          downstreamActivities: downstream,
          timezone: user.preferences.timezone,
        }),
      };
    });

    const activeExposure = commitments
      .filter(
        (c) =>
          c.status !== CommitmentStatus.RESOLVED &&
          c.status !== CommitmentStatus.CANCELLED &&
          c.status !== CommitmentStatus.ARCHIVED &&
          c.amount !== null,
      )
      .reduce((sum, c) => sum + Math.max(0, (c.amount ?? 0) - (c.fulfilledAmount || 0)), 0);

    res.json({
      disclaimer: HEURISTIC_RISK_DISCLAIMER,
      totalFinancialExposure: activeExposure,
      assessments,
    });
  });

  api.post('/risks/recalculate', (req: PactRequest, res) => {
    const commitments = store.recalculateUserRisks(req.pactUserId!);
    res.json({recalculated: true, count: commitments.length});
  });

  // --- ACTION CENTER ENDPOINTS (Human-in-the-loop approval mandatory) ---
  api.get('/actions', (req: PactRequest, res) => {
    res.json({actions: store.getActions(req.pactUserId!)});
  });

  api.post('/actions/generate', rateLimit(20, 60_000), async (req: PactRequest, res) => {
    try {
      const parsed = GenerateActionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid action generation request.'});
        return;
      }

      const commitment = store.getCommitmentById(req.pactUserId!, parsed.data.commitmentId);
      if (!commitment) {
        res.status(404).json({error: 'Commitment not found.'});
        return;
      }

      const evidence = store.getEvidence(req.pactUserId!).filter((e) => e.commitmentId === commitment.id);
      const downstream = getDownstreamActivityLabelsForCommitment(
        commitment.id,
        store.getDependencies(req.pactUserId!),
        store.getCustomNodes(req.pactUserId!),
        store.getCommitments(req.pactUserId!),
      );

      const generated = await generateFollowUpAction({
        commitment,
        evidence,
        downstreamActivities: downstream,
        actionType: parsed.data.actionType,
        tone: parsed.data.tone,
        requestId: req.pactRequestId,
      });

      const draft: ActionDraft = {
        id: `act-${crypto.randomUUID().slice(0, 10)}`,
        userId: req.pactUserId!,
        commitmentId: commitment.id,
        actionType: parsed.data.actionType,
        title: `${commitment.title} — ${parsed.data.actionType.replace(/_/g, ' ')}`,
        recipient: commitment.responsibleParty,
        subject: generated.subject,
        generatedContent: generated.body,
        approvalStatus: 'pending_approval',
        executionStatus: 'draft',
        createdAt: new Date().toISOString(),
        approvedAt: null,
      };

      store.addAction(draft);
      res.status(201).json({action: draft});
    } catch (err) {
      res.status(502).json({error: err instanceof Error ? err.message : 'Failed to draft action.'});
    }
  });

  api.post('/actions/:id/approve', (req: PactRequest, res) => {
    const action = store.getActionById(req.pactUserId!, String(req.params.id));
    if (!action) {
      res.status(404).json({error: 'Action draft not found.'});
      return;
    }
    if (typeof req.body?.generatedContent === 'string' && req.body.generatedContent.trim()) {
      action.generatedContent = req.body.generatedContent.trim();
    }
    action.approvalStatus = 'approved';
    action.executionStatus = req.body?.copied ? 'copied_by_user' : 'ready_to_share';
    action.approvedAt = new Date().toISOString();

    store.addEvent({
      id: `evt-${crypto.randomUUID().slice(0, 10)}`,
      userId: req.pactUserId!,
      commitmentId: action.commitmentId,
      eventType: 'ACTION_APPROVED',
      previousValue: 'pending_approval',
      newValue: 'approved',
      note: `User reviewed and approved ${action.actionType.replace(/_/g, ' ')} draft.`,
      timestamp: action.approvedAt,
    });
    store.save();
    res.json({action});
  });

  // --- CONNECTOR MANAGEMENT ENDPOINTS ---
  api.get('/connectors', (req: PactRequest, res) => {
    res.json({connectors: store.getConnectors(req.pactUserId!)});
  });

  api.post('/connectors/:provider/connect', (req: PactRequest, res) => {
    const provider = String(req.params.provider);
    const connectors = store.getConnectors(req.pactUserId!);
    const conn = connectors.find((c) => c.provider === provider);
    if (!conn) {
      res.status(404).json({error: 'Connector not found.'});
      return;
    }

    if (provider === 'android_notifications') {
      res.status(400).json({
        error: 'Native Android companion app is required for NotificationListenerService. Browser web apps cannot access system notifications.',
        connector: conn,
      });
      return;
    }

    if (provider === 'gmail' || provider === 'google_calendar') {
      // Never mark OAuth connectors as live "Connected" without a completed, verified OAuth grant.
      conn.status = 'Demo mode';
      conn.authorizedScopes = [];
      conn.errorMessage =
        'Live Google OAuth authorization has not been completed. Running in clearly labelled Demo Mode with sample discovery data.';
      conn.lastSync = null;
      store.save();
      res.json({connector: conn, demoMode: true});
      return;
    }

    if (conn.implementationTier === 'live') {
      conn.status = 'Connected';
      conn.errorMessage = null;
      conn.lastSync = new Date().toISOString();
      store.save();
      res.json({connector: conn});
      return;
    }

    res.status(400).json({
      error: `Connector "${conn.name}" cannot be connected directly in the web runtime.`,
      connector: conn,
    });
  });

  api.post('/connectors/:provider/sync', (req: PactRequest, res) => {
    const provider = String(req.params.provider);
    const connectors = store.getConnectors(req.pactUserId!);
    const conn = connectors.find((c) => c.provider === provider);
    if (!conn) {
      res.status(404).json({error: 'Connector not found.'});
      return;
    }

    const nowIso = new Date().toISOString();

    // Clearly labelled demo sync samples for Gmail / Google Calendar ONLY when explicitly in Demo mode
    if (provider === 'gmail' && conn.status === 'Demo mode') {
      conn.lastSync = nowIso;
      store.save();
      res.json({
        connector: conn,
        isDemoSync: true,
        discoveredSamples: [
          {
            sourceReference: 'Demo Gmail: IndiGo Refund Confirmation #IG-9921',
            text: 'Dear passenger, your flight cancellation refund of ₹4,850 has been approved and will be credited to your original payment method within 7 business days.',
          },
          {
            sourceReference: 'Demo Gmail: HR Medical Claim Approval #HR-330',
            text: 'Your outpatient medical reimbursement of ₹3,150 has been approved by HR Finance and will be disbursed by next Friday.',
          },
        ],
      });
      return;
    }

    if (provider === 'google_calendar' && conn.status === 'Demo mode') {
      conn.lastSync = nowIso;
      store.save();
      res.json({
        connector: conn,
        isDemoSync: true,
        discoveredEvents: [
          {
            label: 'Semester Final Viva Presentation',
            date: formatIsoDateInTimezone(new Date(Date.now() + 2 * 86400_000), 'Asia/Kolkata'),
            suggestedDependencyReason: 'Scheduled 24 hours after Laptop Replacement expected delivery.',
          },
          {
            label: 'Remote Technical Interview',
            date: formatIsoDateInTimezone(new Date(Date.now() + 2 * 86400_000), 'Asia/Kolkata'),
            suggestedDependencyReason: 'Requires stable broadband following Internet Service Repair.',
          },
        ],
      });
      return;
    }

    // Refuse to report a fake successful sync for unauthenticated OAuth or native-only providers
    res.status(409).json({
      error:
        provider === 'gmail' || provider === 'google_calendar'
          ? 'Verified OAuth authorization is required for live sync. Enable Demo Mode to test sample sync.'
          : `Live background sync is not available for ${conn.name} in the browser runtime.`,
      connector: conn,
    });
  });

  api.post('/connectors/:provider/disconnect', (req: PactRequest, res) => {
    const provider = String(req.params.provider);
    const connectors = store.getConnectors(req.pactUserId!);
    const conn = connectors.find((c) => c.provider === provider);
    if (!conn) {
      res.status(404).json({error: 'Connector not found.'});
      return;
    }
    if (provider === 'android_notifications') {
      conn.status = 'Native application required';
    } else {
      conn.status = 'Not connected';
    }
    conn.authorizedScopes = [];
    store.save();
    res.json({connector: conn});
  });

  // --- GROUNDED AI ASSISTANT & DAILY BRIEFING ---
  api.post('/assistant/chat', rateLimit(25, 60_000), async (req: PactRequest, res) => {
    try {
      const parsed = AssistantChatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({error: 'Invalid assistant message.'});
        return;
      }
      const user = store.ensureUser(req.pactUserId!, Boolean(req.pactIsGuest));
      const commitments = store.recalculateUserRisks(req.pactUserId!);
      const evidence = store.getEvidence(req.pactUserId!);
      const deps = store.getDependencies(req.pactUserId!);
      const customNodes = store.getCustomNodes(req.pactUserId!);

      const nodeLabels = new Map<string, string>([
        ...commitments.map((c): [string, string] => [`commitment:${c.id}`, c.title]),
        ...customNodes.map((n): [string, string] => [n.id, n.label]),
      ]);
      const depSummary = deps.map(
        (d) =>
          `${nodeLabels.get(d.sourceNodeId) ?? d.sourceNodeId} --[${d.relationshipType}]--> ${
            nodeLabels.get(d.targetNodeId) ?? d.targetNodeId
          }`,
      );

      const answer = await chatWithCommitmentAssistant({
        message: parsed.data.message,
        history: parsed.data.history,
        commitments,
        evidence,
        dependenciesSummary: depSummary,
        todayIso: formatIsoDateInTimezone(new Date(), user.preferences.timezone),
        requestId: req.pactRequestId,
      });

      res.json(answer);
    } catch (err) {
      res.status(502).json({error: err instanceof Error ? err.message : 'Assistant request failed.'});
    }
  });

  api.post('/dashboard/summary', rateLimit(15, 60_000), async (req: PactRequest, res) => {
    try {
      const user = store.ensureUser(req.pactUserId!, Boolean(req.pactIsGuest));
      const commitments = store.recalculateUserRisks(req.pactUserId!);
      if (commitments.length === 0) {
        res.json({
          summary:
            'No commitments tracked yet. Capture a receipt, voice note, or message to build your Personal Commitment Graph.',
          modelIdentifier: 'local-empty-state',
          latencyMs: 0,
        });
        return;
      }
      const briefing = await generateDailyBriefing({
        commitments,
        todayIso: formatIsoDateInTimezone(new Date(), user.preferences.timezone),
        requestId: req.pactRequestId,
      });
      res.json(briefing);
    } catch (err) {
      res.status(502).json({error: err instanceof Error ? err.message : 'Failed to generate daily briefing.'});
    }
  });

  // --- ANALYTICS (Derived strictly from actual workspace records) ---
  api.get('/analytics', (req: PactRequest, res) => {
    const commitments = store.recalculateUserRisks(req.pactUserId!);
    const total = commitments.length;
    const demoCount = commitments.filter((c) => c.isDemo).length;
    const resolved = commitments.filter((c) => c.status === CommitmentStatus.RESOLVED);
    const active = commitments.filter((c) =>
      [
        CommitmentStatus.ACTIVE,
        CommitmentStatus.AT_RISK,
        CommitmentStatus.OVERDUE,
        CommitmentStatus.PARTIALLY_FULFILLED,
        CommitmentStatus.VERIFICATION_PENDING,
        CommitmentStatus.DISPUTED,
      ].includes(c.status),
    );

    const outstandingFinancialValue = active.reduce(
      (sum, c) => sum + (c.amount !== null ? Math.max(0, c.amount - (c.fulfilledAmount || 0)) : 0),
      0,
    );

    // Strictly confirmed recovered amount (RESOLVED + confirmed partial fulfillment)
    const confirmedRecoveredAmount = commitments.reduce((sum, c) => {
      if (c.status === CommitmentStatus.RESOLVED && c.amount !== null) {
        return sum + c.amount;
      }
      if (c.fulfilledAmount > 0) {
        return sum + c.fulfilledAmount;
      }
      return sum;
    }, 0);

    // Average fulfillment delay across resolved commitments with deadlines
    const delays: number[] = [];
    for (const c of resolved) {
      if (c.deadline && c.resolvedAt) {
        const dl = new Date(c.deadline).getTime();
        const resT = new Date(c.resolvedAt).getTime();
        if (!Number.isNaN(dl) && !Number.isNaN(resT)) {
          delays.push(Math.max(0, Math.round((resT - dl) / 86400_000)));
        }
      }
    }
    const averageFulfillmentDelayDays =
      delays.length > 0 ? Number((delays.reduce((a, b) => a + b, 0) / delays.length).toFixed(1)) : 0;

    // Category breakdown
    const catMap = new Map<string, {category: string; count: number; value: number}>();
    for (const c of commitments) {
      const entry = catMap.get(c.category) ?? {category: c.category, count: 0, value: 0};
      entry.count += 1;
      entry.value += c.amount ?? 0;
      catMap.set(c.category, entry);
    }

    // Monthly resolution trend computed from commitment createdAt / resolvedAt timestamps
    const monthMap = new Map<string, {month: string; tracked: number; resolved: number; overdue: number}>();
    for (const c of commitments) {
      const m = c.createdAt.slice(0, 7);
      const bucket = monthMap.get(m) ?? {month: m, tracked: 0, resolved: 0, overdue: 0};
      bucket.tracked += 1;
      if (c.status === CommitmentStatus.RESOLVED) bucket.resolved += 1;
      if (c.status === CommitmentStatus.OVERDUE) bucket.overdue += 1;
      monthMap.set(m, bucket);
    }

    // Frequently delayed responsible parties
    const delayedByParty = new Map<string, {party: string; count: number; totalExposure: number}>();
    for (const c of commitments) {
      if (c.status === CommitmentStatus.OVERDUE || c.status === CommitmentStatus.AT_RISK) {
        const p = delayedByParty.get(c.responsibleParty) ?? {
          party: c.responsibleParty,
          count: 0,
          totalExposure: 0,
        };
        p.count += 1;
        p.totalExposure += Math.max(0, (c.amount ?? 0) - (c.fulfilledAmount || 0));
        delayedByParty.set(c.responsibleParty, p);
      }
    }

    res.json({
      containsDemoData: demoCount > 0,
      demoRecordCount: demoCount,
      totalCommitments: total,
      activeCount: active.length,
      resolvedCount: resolved.length,
      overdueCount: commitments.filter((c) => c.status === CommitmentStatus.OVERDUE).length,
      atRiskCount: commitments.filter((c) => c.status === CommitmentStatus.AT_RISK).length,
      resolutionRate: total > 0 ? Number(((resolved.length / total) * 100).toFixed(1)) : 0,
      outstandingFinancialValue,
      confirmedRecoveredAmount,
      averageFulfillmentDelayDays,
      byCategory: Array.from(catMap.values()).sort((a, b) => b.count - a.count),
      monthlyTrends: Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month)),
      frequentlyDelayed: Array.from(delayedByParty.values()).sort((a, b) => b.count - a.count),
    });
  });

  // --- NOTIFICATIONS ---
  api.get('/notifications', (req: PactRequest, res) => {
    res.json({notifications: store.getNotifications(req.pactUserId!)});
  });

  api.patch('/notifications/:id', (req: PactRequest, res) => {
    const updated = store.markNotificationRead(
      req.pactUserId!,
      String(req.params.id),
      Boolean(req.body?.readStatus ?? true),
    );
    if (!updated) {
      res.status(404).json({error: 'Notification not found.'});
      return;
    }
    res.json({notification: updated});
  });

  // --- AI EVALUATION SUITE ENDPOINTS ---
  api.get('/evaluations', (_req, res) => {
    const categoryCounts: Record<string, number> = {};
    for (const tc of EVALUATION_DATASET) {
      categoryCounts[tc.category] = (categoryCounts[tc.category] ?? 0) + 1;
    }
    res.json({
      datasetSize: EVALUATION_DATASET.length,
      categoryCounts,
      sampleCases: EVALUATION_DATASET.slice(0, 30),
      history: store.getEvaluations(),
    });
  });

  api.post('/evaluations/run', rateLimit(10, 60_000), async (req: PactRequest, res) => {
    try {
      const mode = req.body?.mode === 'live_gemini_sample' ? 'live_gemini_sample' : 'deterministic_suite';
      const run =
        mode === 'live_gemini_sample'
          ? await runLiveGeminiEvaluationSample(req.body?.sampleIds)
          : runDeterministicEvaluationSuite();
      store.addEvaluation(run);
      res.json({run});
    } catch (err) {
      res.status(502).json({error: err instanceof Error ? err.message : 'Evaluation run failed.'});
    }
  });

  app.use('/api', api);

  // Global error handler: ensures storage write failures fail loudly instead of returning 200 OK
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error.';
    console.error('[PACT API ERROR]', message);
    if (!res.headersSent) {
      res.status(500).json({error: message});
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const idx = path.join(distDir, 'index.html');
      if (fs.existsSync(idx)) {
        res.sendFile(idx);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`PACT full-stack server running on http://0.0.0.0:${port}`);
  });
}

// Only start HTTP listener when executed directly (allows Vitest to import createApp)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
