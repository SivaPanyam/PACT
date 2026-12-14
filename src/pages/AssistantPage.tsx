import React, {useState} from 'react';
import {ArrowUpRight, Bot, Send} from 'lucide-react';
import {pactApi} from '../services/api';
import type {Commitment} from '../types/pact';

interface AssistantPageProps {
  commitments: Commitment[];
  onSelectCommitment: (id: string) => void;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  referencedIds?: string[];
  meta?: string;
}

const SUGGESTED_QUESTIONS = [
  'What commitments are overdue?',
  'How much money am I expecting this month?',
  'Which delays could affect my upcoming activities?',
  'What evidence supports my e-commerce refund?',
  'What should I follow up on today?',
  'Has my reimbursement been confirmed?',
];

export const AssistantPage: React.FC<AssistantPageProps> = ({commitments, onSelectCommitment}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Ask anything about your commitments, deadlines, financial exposure, evidence excerpts, or downstream dependencies. Every answer is grounded strictly in your stored PACT records.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const historyPayload = messages
      .slice(-8)
      .map((m) => ({role: m.role, content: m.content}));

    setMessages((prev) => [...prev, {role: 'user', content: trimmed}]);
    setInput('');
    setLoading(true);

    try {
      const res = await pactApi.chatAssistant(trimmed, historyPayload);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          referencedIds: res.referencedCommitmentIds,
          meta: `${res.modelIdentifier} · ${res.latencyMs} ms`,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Unable to query Gemini right now: ${err instanceof Error ? err.message : 'Unknown error'}.`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Suggested Questions */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => void sendPrompt(q)}
            disabled={loading}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] hover:border-[#123D32] dark:hover:border-[#79D8AE] text-xs font-medium text-[#172B24] dark:text-[#ECF3F0] transition-colors text-left"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Grounded Conversation Feed */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] flex flex-col min-h-[460px]">
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[60vh]">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714]'
                    : 'bg-[#F5F7F5] dark:bg-[#0F1D18] text-[#172B24] dark:text-[#ECF3F0] border border-[#E5ECE8] dark:border-[#1E332C]'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#123D32] dark:text-[#79D8AE] mb-1">
                    <Bot className="w-3.5 h-3.5" />
                    <span>PACT Grounded Assistant</span>
                  </div>
                )}
                {m.content}

                {m.referencedIds && m.referencedIds.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-[#DCE4DF] dark:border-[#243E35] flex flex-wrap gap-2">
                    {m.referencedIds.map((refId) => {
                      const c = commitments.find((item) => item.id === refId);
                      if (!c) return null;
                      return (
                        <button
                          key={refId}
                          onClick={() => onSelectCommitment(refId)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#13231E] border border-[#CBD5D0] dark:border-[#2A463C] text-xs font-semibold text-[#123D32] dark:text-[#79D8AE] flex items-center gap-1 hover:underline"
                        >
                          <span>{c.title}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {m.meta && (
                  <p className="mt-2 text-[10px] font-mono text-[#64748B]">{m.meta}</p>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="text-xs text-[#64748B] animate-pulse">
              Checking your commitments, evidence vault, and dependency graph...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="p-3.5 border-t border-[#E5ECE8] dark:border-[#1E332C] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about overdue items, expected refunds, or evidence..."
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#F5F7F5] dark:bg-[#0F1D18] border border-[#CBD5D0] dark:border-[#2A463C] text-sm"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Ask</span>
          </button>
        </form>
      </section>
    </div>
  );
};
