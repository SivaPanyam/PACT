import React, {useEffect, useMemo, useState} from 'react';
import {Download, Eye, Link2, Search, Trash2, X} from 'lucide-react';
import {pactApi} from '../services/api';
import type {Commitment, EvidenceItem} from '../types/pact';
import {formatShortDate} from '../utils/format';

interface EvidenceVaultPageProps {
  commitments: Commitment[];
  onMutated: () => Promise<void>;
}

export const EvidenceVaultPage: React.FC<EvidenceVaultPageProps> = ({commitments, onMutated}) => {
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [previewItem, setPreviewItem] = useState<EvidenceItem | null>(null);
  const [previewMediaUrl, setPreviewMediaUrl] = useState<string | null>(null);

  const load = async () => {
    const res = await pactApi.getEvidence();
    setEvidence(res.evidence);
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    let revokedUrl: string | null = null;
    setPreviewMediaUrl(null);
    if (!previewItem) return;
    if (previewItem.hasMedia || previewItem.blobId) {
      void pactApi.fetchEvidenceMediaUrl(previewItem.id).then((url) => {
        if (url) {
          revokedUrl = url;
          setPreviewMediaUrl(url);
        }
      });
    } else if (previewItem.dataUrl) {
      setPreviewMediaUrl(previewItem.dataUrl);
    }
    return () => {
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [previewItem]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return evidence.filter((e) => {
      if (typeFilter !== 'all' && e.sourceType !== typeFilter) return false;
      if (q) {
        const hay = `${e.sourceReference} ${e.extractedText} ${e.evidenceExcerpt} ${e.transactionRef ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [evidence, query, typeFilter]);

  const handleLink = async (evidenceId: string, commitmentId: string) => {
    await pactApi.linkEvidence(evidenceId, commitmentId || null);
    await load();
    await onMutated();
  };

  const handleDelete = async (id: string) => {
    await pactApi.deleteEvidence(id);
    if (previewItem?.id === id) setPreviewItem(null);
    await load();
    await onMutated();
  };

  const handleDownload = async (ev: EvidenceItem) => {
    if (ev.hasMedia || ev.blobId) {
      const url = await pactApi.fetchEvidenceMediaUrl(ev.id);
      if (url) {
        const a = document.createElement('a');
        a.href = url;
        a.download = ev.fileName || `${ev.id}.png`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }
    }
    const blob = new Blob(
      [
        `PACT Evidence Record\nReference: ${ev.sourceReference}\nSource: ${ev.sourceType}\nCaptured: ${ev.capturedAt}\nSHA-256: ${ev.contentHash}\n\n${ev.extractedText}`,
      ],
      {type: 'text/plain;charset=utf-8'},
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ev.id}-evidence.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search receipts, transcripts, UTR numbers, emails..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] text-sm"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] text-xs font-semibold"
        >
          <option value="all">All evidence types ({evidence.length})</option>
          <option value="camera">Camera</option>
          <option value="screenshot">Screenshot</option>
          <option value="document">Document</option>
          <option value="email">Email</option>
          <option value="voice">Voice transcript</option>
          <option value="payment_evidence">Payment proof</option>
          <option value="sms">SMS</option>
          <option value="whatsapp">WhatsApp</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-10 text-center text-sm text-[#64748B]">
          No evidence files match your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((ev) => {
            const linked = commitments.find((c) => c.id === ev.commitmentId);
            return (
              <div
                key={ev.id}
                className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-bold text-[#172B24] dark:text-[#ECF3F0]">
                        {ev.sourceReference}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
                        {ev.sourceType} · Captured {formatShortDate(ev.capturedAt)}
                        {ev.pageReference ? ` · ${ev.pageReference}` : ''}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] text-[#64748B]">
                      #{ev.contentHash.slice(0, 8)}
                    </span>
                  </div>

                  <p className="text-xs text-[#3D544C] dark:text-[#B9CCC4] line-clamp-3">
                    &ldquo;{ev.evidenceExcerpt}&rdquo;
                  </p>

                  {ev.transactionRef && (
                    <p className="text-xs font-mono text-[#123D32] dark:text-[#79D8AE]">
                      Transaction Ref: {ev.transactionRef}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-[#EDF2EF] dark:border-[#1E332C] space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Link2 className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                    <select
                      aria-label="Link evidence to commitment"
                      value={ev.commitmentId ?? ''}
                      onChange={(e) => void handleLink(ev.id, e.target.value)}
                      className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs"
                    >
                      <option value="">Unlinked evidence</option>
                      {commitments.map((c) => (
                        <option key={c.id} value={c.id}>
                          Linked: {c.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#64748B] truncate">
                      {linked ? `Supports ${linked.responsibleParty}` : 'Not linked yet'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => setPreviewItem(ev)}
                        className="min-h-[36px] px-2.5 rounded-lg hover:bg-[#EDF5F1] dark:hover:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] font-semibold flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview</span>
                      </button>
                      <button
                        onClick={() => void handleDownload(ev)}
                        className="min-h-[36px] px-2.5 rounded-lg hover:bg-[#EDF5F1] dark:hover:bg-[#1A352C] text-[#445B53] dark:text-[#A4B8B0] flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                      <button
                        onClick={() => void handleDelete(ev.id)}
                        className="min-h-[36px] px-2 rounded-lg text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30"
                        aria-label="Delete evidence"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#243E35] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold">{previewItem.sourceReference}</h3>
                <p className="text-xs text-[#64748B] font-mono">
                  {previewItem.sourceType} · {previewItem.capturedAt} · SHA-256 {previewItem.contentHash}
                </p>
              </div>
              <button
                onClick={() => setPreviewItem(null)}
                className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewMediaUrl && previewItem.mimeType?.startsWith('image/') && (
              <div className="space-y-1.5">
                <img
                  src={previewMediaUrl}
                  alt={previewItem.sourceReference}
                  className="w-full max-h-80 object-contain rounded-xl border border-[#DCE4DF]"
                />
                {previewItem.hasMedia && (
                  <p className="text-[11px] text-[#15803D] dark:text-emerald-400">
                    Decrypted on-demand from private AES-256-GCM evidence storage.
                  </p>
                )}
              </div>
            )}
            <div className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1D18] p-4 text-xs whitespace-pre-wrap leading-relaxed">
              {previewItem.extractedText}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
