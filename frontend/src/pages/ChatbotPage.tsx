import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AnimatedOrb, type OrbState } from '../components/chatbot/AnimatedOrb';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { chatApi } from '../services';
import type { ChatHistoryMessage, ChatSourceItem, RetrievedRecordMeta } from '../types';

interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  isClarification?: boolean;
  confidence?: 'high' | 'medium' | 'low';
  sources?: ChatSourceItem[];
  retrievedRecords?: RetrievedRecordMeta[];
}

const SUGGESTED_QUESTIONS = [
  'What are our standard payment and refund policies?',
  'Are there any exceptions to our approval or discount rules?',
  'What risks or past experiences should we know about key vendors?',
];

export function ChatbotPage() {
  const { user, activeBusiness } = useAuth();
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const sendQuestion = async (questionText: string, appendUserMessage = true) => {
    const trimmed = questionText.trim();
    if (!trimmed || isLoading) return;

    const now = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const historyPayload: ChatHistoryMessage[] = messages
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    if (appendUserMessage) {
      const userMsg: UiMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestamp: now,
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
    }

    setError(null);
    setLastFailedQuestion(null);
    setConfirmClear(false);
    setIsLoading(true);
    setOrbState('thinking');

    try {
      const res = await chatApi.ask({
        question: trimmed,
        history: historyPayload,
      });

      const assistantContent =
        res.clarification_required && res.clarification_question
          ? res.clarification_question
          : res.answer;

      const assistantMsg: UiMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: assistantContent,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        isClarification: res.clarification_required,
        confidence: res.confidence,
        sources: res.sources ?? [],
        retrievedRecords: res.retrieved_records ?? [],
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setOrbState('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach TACIT assistant.');
      setLastFailedQuestion(trimmed);
      setOrbState('error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input, true);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input, true);
    }
  };

  const handleClearConfirmed = () => {
    setMessages([]);
    setError(null);
    setLastFailedQuestion(null);
    setConfirmClear(false);
    setExpandedSources({});
  };

  const toggleSource = (msgId: string) => {
    setExpandedSources((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  const effectiveOrbState: OrbState =
    orbState === 'idle' && input.trim().length > 0 ? 'listening' : orbState;

  return (
    <AppShell title="AI Chatbot">
      <div className="chatbot-container">
        <div className="chatbot-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {messages.length > 0 && <AnimatedOrb state={effectiveOrbState} size="sm" />}
            <div>
              <h2 className="chatbot-title">TACIT AI Assistant</h2>
              <p className="chatbot-subtitle">
                {effectiveOrbState === 'thinking'
                  ? 'Thinking...'
                  : 'Answers grounded strictly in your business\u2019s approved knowledge.'}
              </p>
            </div>
          </div>

          {messages.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {confirmClear ? (
                <>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Clear chat?
                  </span>
                  <button
                    type="button"
                    onClick={handleClearConfirmed}
                    className="chatbot-secondary-btn"
                    style={{ color: 'var(--danger-text)' }}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="chatbot-secondary-btn"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="chatbot-secondary-btn"
                >
                  New Conversation
                </button>
              )}
            </div>
          )}
        </div>

        {messages.length === 0 ? (
          <div className="chatbot-landing">
            <AnimatedOrb state={effectiveOrbState} size="lg" interactive />
            <div>
              <h3 className="chatbot-landing-greeting">
                {user?.email ? `Hello, ${user.email.split('@')[0]}` : 'Welcome to TACIT AI'}
              </h3>
              <p className="chatbot-landing-sub">
                Ask anything about {activeBusiness?.name ?? 'your business'}&apos;s approved
                policies, decisions, and operational knowledge.
              </p>
            </div>

            <div className="chatbot-suggestions" style={{ width: '100%', maxWidth: 540 }}>
              <span className="chatbot-suggestions-label">Suggested Questions</span>
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendQuestion(q, true)}
                  className="chatbot-suggestion-btn"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="chatbot-messages">

          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const isExpanded = Boolean(expandedSources[msg.id]);
            const hasSources = Boolean(msg.sources && msg.sources.length > 0);
            const metaById = new Map(
              (msg.retrievedRecords ?? []).map((r) => [r.record_id, r])
            );

            return (
              <div
                key={msg.id}
                className={`chatbot-msg-row ${isUser ? 'user' : 'assistant'}`}
              >
                <div
                  className={`chatbot-bubble ${
                    isUser ? 'user' : msg.isClarification ? 'clarification' : 'assistant'
                  }`}
                >
                  {msg.isClarification && (
                    <div className="chatbot-clarification-tag">Clarification Needed</div>
                  )}

                  <div>{msg.content}</div>

                  {!isUser && !msg.isClarification && (hasSources || msg.confidence) && (
                    <div className="chatbot-meta">
                      <div className="chatbot-meta-bar">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          {msg.confidence && (
                            <span className="chatbot-confidence">
                              Confidence: {msg.confidence}
                            </span>
                          )}
                          {hasSources && (
                            <span>
                              {msg.sources!.length}{' '}
                              {msg.sources!.length === 1 ? 'source' : 'sources'}
                            </span>
                          )}
                        </div>

                        {hasSources && (
                          <button
                            type="button"
                            onClick={() => toggleSource(msg.id)}
                            className="chatbot-toggle-btn"
                          >
                            {isExpanded ? 'Hide sources' : 'View sources'}
                          </button>
                        )}
                      </div>

                      {hasSources && !isExpanded && (
                        <div className="chatbot-source-pills">
                          {msg.sources!.map((src) => (
                            <span key={src.record_id} className="chatbot-source-pill">
                              {src.title || src.record_id}
                              {src.category ? ` · ${src.category}` : ''}
                            </span>
                          ))}
                        </div>
                      )}

                      {hasSources && isExpanded && (
                        <div className="chatbot-source-cards">
                          {msg.sources!.map((src) => {
                            const meta = metaById.get(src.record_id);
                            const excerpt =
                              src.supporting_excerpt ?? meta?.supporting_source_text;
                            return (
                              <div key={src.record_id} className="chatbot-source-card">
                                <div className="chatbot-source-card-header">
                                  <span>{src.title || src.record_id}</span>
                                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                                    {src.category && (
                                      <span className="chatbot-source-pill">
                                        {src.category}
                                      </span>
                                    )}
                                    {src.source_id && (
                                      <span className="chatbot-confidence">
                                        Source: {src.source_id}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {excerpt && (
                                  <p className="chatbot-source-excerpt">{excerpt}</p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <span className="chatbot-timestamp">{msg.timestamp}</span>
              </div>
            );
          })}

          {isLoading && (
            <div className="chatbot-msg-row assistant">
              <div className="chatbot-bubble assistant" style={{ color: 'var(--text-muted)' }}>
                Analyzing knowledge records...
              </div>
            </div>
          )}

          {error && (
            <div className="chatbot-error">
              <span>{error}</span>
              {lastFailedQuestion && (
                <button
                  type="button"
                  onClick={() => void sendQuestion(lastFailedQuestion, false)}
                  className="chatbot-secondary-btn"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
        )}

        <form onSubmit={handleSubmit} className="chatbot-input-bar">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question... (Enter to send, Shift+Enter for new line)"
            maxLength={1500}
            aria-label="Ask TACIT a question"
            className="chatbot-textarea"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="chatbot-send-btn"
          >
            {isLoading ? 'Sending...' : 'Send'}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
