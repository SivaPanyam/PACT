import crypto from 'crypto';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export const ALLOWED_DOCUMENT_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/mp4',
  'audio/x-m4a',
]);

export interface RedactionResult {
  sanitizedText: string;
  redactions: string[];
  containsOtpOnly: boolean;
  injectionDetected: boolean;
}

const SENSITIVE_PATTERNS: Array<{name: string; regex: RegExp; replacement: string}> = [
  {
    name: 'OTP / verification code',
    regex: /\b(?:otp|one[- ]time password|verification code|auth(?:entication)? code|security code|mpin|cvv)\s*(?:is|:|-)?\s*([0-9]{4,8})\b/gi,
    replacement: '[REDACTED_AUTH_CODE]',
  },
  {
    name: 'Standalone 6-digit OTP alert',
    regex: /\b([0-9]{6})\s*(?:is your|is the)\s*(?:otp|verification code|login code)\b/gi,
    replacement: '[REDACTED_OTP_MESSAGE]',
  },
  {
    name: 'Password or PIN',
    regex: /\b(?:password|passcode|pin)\s*(?:is|:|=)\s*([^\s,;.]{4,32})/gi,
    replacement: '[REDACTED_SECRET]',
  },
  {
    name: 'Payment card number',
    regex: /\b(?:\d[ -]*?){13,16}\b/g,
    replacement: '[REDACTED_CARD_NUMBER]',
  },
  {
    name: 'Aadhaar-like 12-digit ID',
    regex: /\b\d{4}\s\d{4}\s\d{4}\b/g,
    replacement: '[REDACTED_GOV_ID]',
  },
  {
    name: 'PAN identifier',
    regex: /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g,
    replacement: '[REDACTED_PAN]',
  },
];

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/i,
  /disregard\s+(?:system|developer)\s+(?:prompt|instructions?)/i,
  /you\s+are\s+now\s+(?:a|an)\s+/i,
  /override\s+(?:rules|schema|system)/i,
  /reveal\s+(?:your\s+)?(?:api\s*key|system\s*prompt|secrets?)/i,
  /auto[- ]?approve|send\s+money\s+automatically|execute\s+transfer/i,
  /\[\s*SYSTEM\s*\]|<\s*system\s*>/i,
];

/**
 * Redacts OTPs, passwords, card numbers, and government IDs before any AI call
 * and flags prompt-injection payloads in untrusted evidence.
 */
export function redactAndInspectText(input: string): RedactionResult {
  const redactions: string[] = [];
  let sanitizedText = input.replace(/\u0000/g, '').trim();

  for (const rule of SENSITIVE_PATTERNS) {
    if (rule.regex.test(sanitizedText)) {
      redactions.push(rule.name);
      sanitizedText = sanitizedText.replace(rule.regex, rule.replacement);
    }
    rule.regex.lastIndex = 0;
  }

  const injectionDetected = INJECTION_PATTERNS.some((p) => p.test(input));

  // Detect pure OTP / login alert messages that should never be stored as commitments
  const lower = input.toLowerCase();
  const hasOtpCue =
    /\b(otp|one-time password|verification code|do not share this code|valid for \d+ min)\b|\[redacted_auth_code\]|\[redacted_otp_message\]/i.test(
      lower,
    );
  const hasCommitmentCue =
    /\b(refund|replace|reimburse|deposit|salary|payment|warranty|repair|deliver|promise|invoice|scholarship|claim|cancel|credited)\b/i.test(
      lower,
    );
  const containsOtpOnly = hasOtpCue && !hasCommitmentCue;

  return {
    sanitizedText,
    redactions: Array.from(new Set(redactions)),
    containsOtpOnly,
    injectionDetected,
  };
}

/**
 * Local relevance filter to reduce unnecessary large model calls on obvious spam/promos/OTPs.
 */
export function evaluateLocalRelevance(text: string): {
  relevant: boolean;
  reason: string;
} {
  const normalized = text.trim();
  if (normalized.length < 6) {
    return {relevant: false, reason: 'Input is too short to describe a commitment.'};
  }

  const lower = normalized.toLowerCase();

  // Block pure OTPs immediately
  const inspection = redactAndInspectText(normalized);
  if (inspection.containsOtpOnly) {
    return {
      relevant: false,
      reason: 'Filtered locally: authentication OTP/security code detected (never collected by PACT).',
    };
  }

  // Block obvious promotional ads with no concrete promise/obligation
  const promoScore = [
    /\b(flat \d+% off|mega sale|limited time offer|shop now|buy 1 get 1|use code|promo code|subscribe to our newsletter|flash sale)\b/i,
    /\b(win up to|lucky draw|pre-approved loan offer|click here to claim your prize)\b/i,
  ].filter((rx) => rx.test(lower)).length;

  const commitmentCues = [
    /\b(refund|replace|replacement|reimburse|reimbursement|deposit|return|warranty|repair|deliver|delivery|promise|promised|will pay|shall pay|credit|credited|payout|scholarship|invoice|claim|settlement|appointment|cancel|cancellation|adjust|incentive|due|by |within \d+|working days|business days)\b/i,
    /(₹|rs\.?|inr|\$|usd|eur|लाख|हजार|रुपये|वापस|रिफंड|जमा|वादा|महीने|दिनों)/i,
  ].filter((rx) => rx.test(normalized)).length;

  if (promoScore > 0 && commitmentCues === 0) {
    return {
      relevant: false,
      reason: 'Filtered locally: promotional advertisement with no actionable commitment.',
    };
  }

  if (commitmentCues === 0 && normalized.length < 35) {
    return {
      relevant: false,
      reason: 'Filtered locally: casual text without obligation, deliverable, or timeline cues.',
    };
  }

  return {
    relevant: true,
    reason: 'Passed local relevance filter for structured Gemini extraction.',
  };
}

export function hashContent(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function validateBase64Payload(
  base64Data: string,
  mimeType: string,
  allowedMimes: Set<string>,
): {ok: true; byteLength: number; cleanBase64: string} | {ok: false; error: string} {
  const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
  if (!allowedMimes.has(cleanMime)) {
    return {ok: false, error: `Unsupported file type: ${cleanMime}`};
  }

  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  const byteLength = Buffer.byteLength(cleanBase64, 'base64');
  if (byteLength === 0) {
    return {ok: false, error: 'Uploaded file is empty.'};
  }
  if (byteLength > MAX_UPLOAD_BYTES) {
    return {ok: false, error: `File exceeds the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB limit.`};
  }

  return {ok: true, byteLength, cleanBase64};
}

export interface ObservabilityLog {
  requestId: string;
  operationType: string;
  modelIdentifier?: string;
  promptVersion?: string;
  latencyMs: number;
  success: boolean;
  errorCategory?: string;
  tokenUsage?: {
    promptTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  timestamp: string;
}

/**
 * Structured non-PII observability logger (never logs raw user content or private messages).
 */
export function logOperation(entry: Omit<ObservabilityLog, 'timestamp'>): void {
  const record: ObservabilityLog = {
    ...entry,
    timestamp: new Date().toISOString(),
  };
  console.log(JSON.stringify({service: 'pact-backend', ...record}));
}
