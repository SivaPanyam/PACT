import React, {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  FileText,
  Mic,
  MicOff,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {pactApi} from '../services/api';
import {
  CommitmentStatus,
  type CapturePipelineResponse,
  type CommitmentCategory,
  type ExtractedCommitmentDraft,
  type SourceType,
} from '../types/pact';
import {generateSampleReceiptPngDataUrl} from '../utils/format';
import {ImageRedactionEditor} from '../components/ImageRedactionEditor';

export type CaptureTab = 'camera' | 'voice' | 'screenshot' | 'document' | 'text';

interface SmartCapturePageProps {
  initialMode?: CaptureTab;
  initialSharedText?: string;
  onSaved: (commitmentId: string) => void;
}

const PROCESSING_STAGES = [
  'Reading evidence & running local privacy redaction',
  'Identifying actionable commitments',
  'Extracting deadlines & triggering conditions',
  'Checking existing records for duplicates',
  'Preparing suggested next actions',
];

const CATEGORIES: CommitmentCategory[] = [
  'refund',
  'replacement',
  'warranty',
  'reimbursement',
  'freelance_payment',
  'security_deposit',
  'insurance',
  'scholarship',
  'service_appointment',
  'repair',
  'subscription',
  'delivery',
  'other',
];

export const SmartCapturePage: React.FC<SmartCapturePageProps> = ({
  initialMode = 'camera',
  initialSharedText = '',
  onSaved,
}) => {
  const [mode, setMode] = useState<CaptureTab>(initialMode);
  const [textInput, setTextInput] = useState(initialSharedText);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [redactedDataUrl, setRedactedDataUrl] = useState<string | null>(null);
  const [redactionBoxCount, setRedactionBoxCount] = useState(0);
  const [cloudMediaConsent, setCloudMediaConsent] = useState(true);
  const [previewMime, setPreviewMime] = useState<string>('image/png');
  const [fileName, setFileName] = useState<string | null>(null);
  const [documentText, setDocumentText] = useState<string | null>(null);

  // Camera live viewfinder
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  // Voice recording
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceTranscript, setVoiceTranscript] = useState('');

  // Processing pipeline UI
  const [processing, setProcessing] = useState(false);
  const [activeStage, setActiveStage] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pipelineResult, setPipelineResult] = useState<CapturePipelineResponse | null>(null);
  const [editableDrafts, setEditableDrafts] = useState<ExtractedCommitmentDraft[]>([]);
  const [savingIdx, setSavingIdx] = useState<number | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialSharedText) {
      setMode('text');
      setTextInput(initialSharedText);
    }
  }, [initialSharedText]);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startLiveCamera = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Live camera stream is not supported in this browser. Use Upload Photo or Sample Receipt below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {facingMode: 'environment'},
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setErrorMsg('Camera permission was denied or unavailable. You can still upload a receipt image or load the sample receipt.');
    }
  };

  const snapCameraPhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 720;
    canvas.height = video.videoHeight || 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setPreviewDataUrl(dataUrl);
    setPreviewMime('image/jpeg');
    setFileName(`camera-capture-${Date.now()}.jpg`);
    stopCameraStream();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, expectedMode: 'image' | 'document') => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('File exceeds 10 MB limit.');
      return;
    }
    setFileName(file.name);
    setPreviewMime(file.type || (expectedMode === 'image' ? 'image/png' : 'application/pdf'));

    if (file.type === 'text/plain') {
      const reader = new FileReader();
      reader.onload = () => {
        setDocumentText(String(reader.result ?? ''));
        setPreviewDataUrl(null);
      };
      reader.readAsText(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        setPreviewDataUrl(String(reader.result ?? ''));
        setDocumentText(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleLoadSampleReceipt = () => {
    setErrorMsg(null);
    const png = generateSampleReceiptPngDataUrl();
    setPreviewDataUrl(png);
    setPreviewMime('image/png');
    setFileName('sample-metrotech-refund-receipt.png');
    setDocumentText(null);
  };

  const startVoiceRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Microphone recording is unavailable in this browser. You can type or load the sample voice statement below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, {mimeType});
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, {type: mimeType});
        const reader = new FileReader();
        reader.onload = () => {
          void runPipeline(async () =>
            pactApi.captureAudio({
              dataUrl: String(reader.result ?? ''),
              mimeType,
            }),
          );
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = recorder;
      setRecordingSeconds(0);
      setIsRecording(true);
      recorder.start();
    } catch {
      setErrorMsg('Microphone permission was denied. You can still type or test with the sample voice statement.');
    }
  };

  const stopVoiceRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const runPipeline = async (executor: () => Promise<CapturePipelineResponse>) => {
    setErrorMsg(null);
    setPipelineResult(null);
    setEditableDrafts([]);
    setProcessing(true);
    setActiveStage(0);

    const interval = window.setInterval(() => {
      setActiveStage((prev) => (prev < PROCESSING_STAGES.length - 1 ? prev + 1 : prev));
    }, 450);

    try {
      const result = await executor();
      setActiveStage(PROCESSING_STAGES.length - 1);
      setPipelineResult(result);
      setEditableDrafts(result.commitments);
      if (result.extractedText && mode === 'voice') {
        setVoiceTranscript(result.extractedText);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Extraction failed. Please try again.');
    } finally {
      window.clearInterval(interval);
      setProcessing(false);
    }
  };

  const handleAnalyzeCurrentMode = async () => {
    if (mode === 'text') {
      if (!textInput.trim()) {
        setErrorMsg('Paste a message, email, or SMS text first.');
        return;
      }
      await runPipeline(() => pactApi.captureText(textInput, 'text'));
    } else if (mode === 'voice') {
      if (!voiceTranscript.trim()) {
        setErrorMsg('Record audio with the microphone button or enter/load a voice statement.');
        return;
      }
      await runPipeline(() => pactApi.captureAudio({transcript: voiceTranscript}));
    } else if (mode === 'camera' || mode === 'screenshot') {
      const payloadUrl = redactedDataUrl || previewDataUrl;
      if (!payloadUrl) {
        setErrorMsg('Capture a photo, upload an image, or click "Load Sample Receipt" first.');
        return;
      }
      if (!cloudMediaConsent) {
        setErrorMsg('Please confirm cloud AI media processing consent below before uploading an image.');
        return;
      }
      const uploadMime = redactionBoxCount > 0 ? 'image/png' : previewMime;
      await runPipeline(() =>
        pactApi.captureImage(
          payloadUrl,
          uploadMime,
          mode === 'camera' ? 'camera' : 'screenshot',
          redactionBoxCount > 0
            ? `User masked ${redactionBoxCount} sensitive region(s) locally before upload.`
            : undefined,
          cloudMediaConsent,
        ),
      );
    } else if (mode === 'document') {
      const payloadUrl =
        previewMime.startsWith('image/') && redactedDataUrl ? redactedDataUrl : previewDataUrl;
      if (!payloadUrl && !documentText) {
        setErrorMsg('Upload a PDF, image, or TXT document first.');
        return;
      }
      if (payloadUrl && !cloudMediaConsent) {
        setErrorMsg('Please confirm cloud AI document processing consent below before uploading.');
        return;
      }
      await runPipeline(() =>
        pactApi.captureDocument({
          dataUrl: payloadUrl ?? undefined,
          mimeType:
            previewMime.startsWith('image/') && redactionBoxCount > 0 ? 'image/png' : previewMime,
          textContent: documentText ?? undefined,
          fileName: fileName ?? undefined,
          cloudMediaConsent,
        }),
      );
    }
  };

  const updateDraftField = <K extends keyof ExtractedCommitmentDraft>(
    idx: number,
    field: K,
    value: ExtractedCommitmentDraft[K],
  ) => {
    setEditableDrafts((prev) => prev.map((d, i) => (i === idx ? {...d, [field]: value} : d)));
  };

  const handleConfirmSave = async (idx: number) => {
    const draft = editableDrafts[idx];
    if (!draft) return;
    setSavingIdx(idx);
    setErrorMsg(null);
    try {
      const sourceType: SourceType = draft.source_type || (mode as SourceType);
      const res = await pactApi.createCommitment({
        title: draft.title,
        category: draft.category,
        responsibleParty: draft.responsible_party,
        beneficiary: draft.beneficiary || 'User',
        expectedOutcome: draft.expected_outcome,
        amount: draft.amount,
        currency: draft.currency || 'INR',
        commitmentDate: draft.commitment_date ?? undefined,
        deadline: draft.deadline,
        deadlineRule: draft.deadline_rule,
        conditions: draft.conditions,
        status: CommitmentStatus.ACTIVE,
        priority: (draft.amount ?? 0) >= 10000 ? 'high' : 'medium',
        extractionConfidence: draft.confidence,
        extractionExplanation: draft.extraction_explanation || 'Extracted by Gemini and verified by user.',
        evidenceExcerpt: draft.evidence_excerpt,
        sourceType,
        missingInformation: draft.missing_information,
        recommendedNextAction: `Track deadline and verify ${draft.expected_outcome}`,
        evidencePayload: {
          sourceType,
          sourceReference: fileName || `${mode} capture`,
          fileName,
          mimeType: redactionBoxCount > 0 ? 'image/png' : previewMime,
          dataUrl:
            (redactedDataUrl || previewDataUrl) && (redactedDataUrl || previewDataUrl)!.length < 4_000_000
              ? redactedDataUrl || previewDataUrl
              : null,
          extractedText: pipelineResult?.extractedText || draft.evidence_excerpt,
          evidenceExcerpt: draft.evidence_excerpt,
        },
      });
      onSaved(res.commitment.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save commitment.');
    } finally {
      setSavingIdx(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Mode Segmented Selector */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E]">
        {(
          [
            {id: 'camera', label: 'Camera', icon: <Camera className="w-4 h-4" />},
            {id: 'voice', label: 'Voice', icon: <Mic className="w-4 h-4" />},
            {id: 'screenshot', label: 'Screenshot', icon: <Upload className="w-4 h-4" />},
            {id: 'document', label: 'Document', icon: <FileText className="w-4 h-4" />},
            {id: 'text', label: 'Paste text', icon: <Sparkles className="w-4 h-4" />},
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              stopCameraStream();
              setMode(tab.id);
              setErrorMsg(null);
            }}
            className={`flex-1 min-w-[100px] min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
              mode === tab.id
                ? 'bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714]'
                : 'text-[#445B53] dark:text-[#A4B8B0] hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Capture Input Workspace */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 sm:p-6 space-y-4">
        {mode === 'camera' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold">Camera receipt &amp; document capture</h2>
                <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
                  Capture physical receipts, warranties, or invoices. Gemini reads visible text and extracts structured commitments.
                </p>
              </div>
              <button
                onClick={handleLoadSampleReceipt}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E4F7EE] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold whitespace-nowrap"
              >
                Load sample refund receipt
              </button>
            </div>

            {cameraActive ? (
              <div className="space-y-3">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full max-h-80 rounded-2xl bg-black object-cover"
                />
                <div className="flex items-center gap-3">
                  <button
                    onClick={snapCameraPhoto}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#123D32] text-white text-sm font-semibold"
                  >
                    Capture photo
                  </button>
                  <button
                    onClick={stopCameraStream}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#DCE4DF] text-sm font-semibold"
                  >
                    Cancel camera
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => void startLiveCamera()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center gap-2"
                >
                  <Camera className="w-4 h-4" />
                  <span>Open live camera</span>
                </button>
                <label className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] text-sm font-semibold flex items-center gap-2 cursor-pointer hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28]">
                  <Upload className="w-4 h-4" />
                  <span>Upload / Mobile camera</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => handleFileChange(e, 'image')}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            {previewDataUrl && (
              <ImageRedactionEditor
                sourceDataUrl={previewDataUrl}
                fileName={fileName}
                onRedactedChange={(url, count) => {
                  setRedactedDataUrl(url);
                  setRedactionBoxCount(count);
                }}
              />
            )}
          </div>
        )}

        {mode === 'voice' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold">Voice commitment capture</h2>
                <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
                  Explicit push-to-talk recording only — never listens in the background. Supports English, Hindi, and Hinglish.
                </p>
              </div>
              <button
                onClick={() =>
                  setVoiceTranscript(
                    'My landlord promised to return my ₹15,000 security deposit within seven days.',
                  )
                }
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E4F7EE] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold whitespace-nowrap"
              >
                Load sample voice statement
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!isRecording ? (
                <button
                  onClick={() => void startVoiceRecording()}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center gap-2"
                >
                  <Mic className="w-4 h-4" />
                  <span>Start microphone recording</span>
                </button>
              ) : (
                <button
                  onClick={stopVoiceRecording}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#DC2626] text-white text-sm font-semibold flex items-center gap-2"
                >
                  <MicOff className="w-4 h-4" />
                  <span className="font-mono tabular-nums">Stop &amp; Transcribe ({recordingSeconds}s)</span>
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1.5">
                Spoken transcript (review or edit before extraction)
              </label>
              <textarea
                rows={3}
                value={voiceTranscript}
                onChange={(e) => setVoiceTranscript(e.target.value)}
                placeholder='Example: "My landlord promised to return my ₹15,000 security deposit by December 25."'
                className="w-full rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] p-3.5 text-sm"
              />
            </div>
          </div>
        )}

        {mode === 'screenshot' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold">Screenshot import (WhatsApp, SMS, Support Chat)</h2>
                <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
                  Upload PNG, JPG, or WEBP screenshots (max 10 MB). Gemini extracts commitments and saves the screenshot in your Evidence Vault.
                </p>
              </div>
              <button
                onClick={handleLoadSampleReceipt}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E4F7EE] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold"
              >
                Load sample screenshot
              </button>
            </div>

            <label className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#A8BDB3] dark:border-[#2B493E] p-8 cursor-pointer hover:bg-[#F5F7F5] dark:hover:bg-[#0F1D18]">
              <Upload className="w-6 h-6 text-[#123D32] dark:text-[#79D8AE]" />
              <span className="mt-2 text-sm font-semibold">Choose screenshot image</span>
              <span className="mt-0.5 text-xs text-[#64748B]">PNG, JPG, JPEG, WEBP up to 10 MB</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleFileChange(e, 'image')}
                className="hidden"
              />
            </label>

            {previewDataUrl && (
              <ImageRedactionEditor
                sourceDataUrl={previewDataUrl}
                fileName={fileName}
                onRedactedChange={(url, count) => {
                  setRedactedDataUrl(url);
                  setRedactionBoxCount(count);
                }}
              />
            )}
          </div>
        )}

        {mode === 'document' && (
          <div className="space-y-4">
            <div>
              <h2 className="font-display text-base font-bold">Document upload (PDF, Invoices, Agreements, TXT)</h2>
              <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
                Supported formats: PDF, PNG, JPG, WEBP, TXT (up to 10 MB). MIME validation and SHA-256 hashing run server-side.
              </p>
            </div>

            <label className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#A8BDB3] dark:border-[#2B493E] p-8 cursor-pointer hover:bg-[#F5F7F5] dark:hover:bg-[#0F1D18]">
              <FileText className="w-6 h-6 text-[#123D32] dark:text-[#79D8AE]" />
              <span className="mt-2 text-sm font-semibold">{fileName || 'Select agreement, invoice, or warranty file'}</span>
              <span className="mt-0.5 text-xs text-[#64748B]">PDF, TXT, PNG, JPG, WEBP</span>
              <input
                type="file"
                accept=".pdf,.txt,image/png,image/jpeg,image/webp"
                onChange={(e) => handleFileChange(e, 'document')}
                className="hidden"
              />
            </label>

            {documentText && (
              <pre className="p-3 rounded-xl bg-[#F5F7F5] dark:bg-[#0F1D18] text-xs overflow-x-auto max-h-40 whitespace-pre-wrap">
                {documentText.slice(0, 800)}
              </pre>
            )}
          </div>
        )}

        {mode === 'text' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold">Paste email, WhatsApp, or SMS message</h2>
                <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
                  OTPs, passwords, and card numbers are automatically redacted before Gemini sees the text.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() =>
                    setTextInput(
                      'ShopKart Returns: Return picked up for Order #SK-81209. Your refund of ₹2,499 will be credited within 5 business days after warehouse receipt.',
                    )
                  }
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-[#EDF5F1] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold"
                >
                  Conditional refund sample
                </button>
                <button
                  onClick={() =>
                    setTextInput(
                      'मकान मालिक ने 25 दिसंबर तक ₹15,000 सिक्योरिटी डिपॉजिट वापस करने का वादा किया है।',
                    )
                  }
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-[#EDF5F1] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold"
                >
                  Hindi sample
                </button>
              </div>
            </div>
            <textarea
              rows={5}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Paste any promise, refund confirmation, reimbursement approval, or service ticket..."
              className="w-full rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] p-4 text-sm"
            />
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3.5 text-xs text-[#DC2626] dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {(mode === 'camera' || mode === 'screenshot' || (mode === 'document' && previewDataUrl)) && (
          <label className="flex items-start gap-3 rounded-xl bg-[#F5F7F5] dark:bg-[#0F1C18] border border-[#DCE4DF] dark:border-[#1F352E] p-3.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={cloudMediaConsent}
              onChange={(e) => setCloudMediaConsent(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#123D32] shrink-0"
            />
            <span className="text-[#445B53] dark:text-[#B4C6BE]">
              <strong className="text-[#172B24] dark:text-[#ECF3F0]">
                Cloud AI media consent:
              </strong>{' '}
              I confirm sensitive details are masked above (if any) and consent to sending this{' '}
              {redactionBoxCount > 0 ? 'redacted ' : ''}
              file to Google Gemini for structured commitment extraction. Saved files are encrypted
              at rest (AES-256-GCM).
            </span>
          </label>
        )}

        <div className="pt-2 flex justify-end">
          <button
            onClick={() => void handleAnalyzeCurrentMode()}
            disabled={processing}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            <span>{processing ? 'Running Gemini pipeline...' : 'Extract commitments with Gemini'}</span>
          </button>
        </div>
      </section>

      {/* 5-Stage Processing Stepper */}
      {processing && (
        <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-6 space-y-3">
          <h3 className="font-display text-sm font-bold">Processing evidence</h3>
          <div className="space-y-2.5">
            {PROCESSING_STAGES.map((stage, idx) => {
              const done = idx < activeStage;
              const current = idx === activeStage;
              return (
                <div key={stage} className="flex items-center gap-3 text-xs sm:text-sm">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono shrink-0 ${
                      done
                        ? 'bg-[#15803D] text-white'
                        : current
                          ? 'bg-[#123D32] text-[#79D8AE] dark:bg-[#79D8AE] dark:text-[#0C1714]'
                          : 'bg-[#E5ECE8] dark:bg-[#1E332C] text-[#64748B]'
                    }`}
                  >
                    {done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                  </span>
                  <span
                    className={
                      done || current
                        ? 'text-[#172B24] dark:text-[#ECF3F0] font-medium'
                        : 'text-[#64748B]'
                    }
                  >
                    {stage}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Extraction Result & Editable Confirmation Form */}
      {pipelineResult && !processing && (
        <section className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#445B53] dark:text-[#A4B8B0] space-y-1">
              <p className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">
                {pipelineResult.contains_commitment
                  ? `Extracted ${editableDrafts.length} structured commitment${editableDrafts.length === 1 ? '' : 's'} — review before saving`
                  : 'No actionable commitment detected'}
              </p>
              <p>
                {pipelineResult.relevanceReason} · Model: <span className="font-mono">{pipelineResult.modelIdentifier}</span> ·{' '}
                <span className="font-mono tabular-nums">{pipelineResult.latencyMs} ms</span>
              </p>
              {pipelineResult.redactionSummary.length > 0 && (
                <p className="text-[#15803D] dark:text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Redacted locally: {pipelineResult.redactionSummary.join(', ')}</span>
                </p>
              )}
            </div>
          </div>

          {pipelineResult.duplicateWarnings.length > 0 && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-4 text-xs text-amber-900 dark:text-amber-200">
              <p className="font-semibold">Possible duplicate detected in your ledger:</p>
              {pipelineResult.duplicateWarnings.map((w, i) => (
                <p key={i} className="mt-1">
                  • {w.existingTitle}: {w.reason}
                </p>
              ))}
            </div>
          )}

          {editableDrafts.map((draft, idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5ECE8] dark:border-[#1E332C]">
                <div>
                  <h3 className="font-display text-base font-bold">Review extracted commitment #{idx + 1}</h3>
                  <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
                    Extraction indicator: <span className="font-mono tabular-nums">{Math.round(draft.confidence * 100)}%</span> (non-calibrated indicator — please verify all fields)
                  </p>
                </div>
                <button
                  onClick={() => setEditableDrafts((prev) => prev.filter((_, i) => i !== idx))}
                  className="min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Reject</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1">
                    Commitment title
                  </label>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => updateDraftField(idx, 'title', e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1">
                    Responsible party
                  </label>
                  <input
                    type="text"
                    value={draft.responsible_party}
                    onChange={(e) => updateDraftField(idx, 'responsible_party', e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1">
                    Category
                  </label>
                  <select
                    value={draft.category}
                    onChange={(e) => updateDraftField(idx, 'category', e.target.value as CommitmentCategory)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1">
                    Amount ({draft.currency || 'INR'}) — leave blank if non-financial
                  </label>
                  <input
                    type="number"
                    value={draft.amount ?? ''}
                    onChange={(e) =>
                      updateDraftField(idx, 'amount', e.target.value === '' ? null : Number(e.target.value))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1">
                    Expected deadline (YYYY-MM-DD)
                  </label>
                  <input
                    type="date"
                    value={draft.deadline ?? ''}
                    onChange={(e) => updateDraftField(idx, 'deadline', e.target.value || null)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1">
                    Expected outcome
                  </label>
                  <input
                    type="text"
                    value={draft.expected_outcome}
                    onChange={(e) => updateDraftField(idx, 'expected_outcome', e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1D18] p-3.5 text-xs space-y-1.5">
                <p className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">Preserved source excerpt</p>
                <p className="text-[#445B53] dark:text-[#A4B8B0]">&ldquo;{draft.evidence_excerpt}&rdquo;</p>
                {draft.extraction_explanation && (
                  <p className="text-[#64748B] dark:text-[#869E95] pt-1">
                    Reasoning: {draft.extraction_explanation}
                  </p>
                )}
                {draft.missing_information.length > 0 && (
                  <p className="text-[#D97706] dark:text-amber-400 pt-1">
                    Missing / needs confirmation: {draft.missing_information.join('; ')}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => void handleConfirmSave(idx)}
                  disabled={savingIdx === idx}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{savingIdx === idx ? 'Saving...' : 'Confirm & save to ledger'}</span>
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
