import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Loader2, Mic, Square, Upload, Volume2, VolumeX } from 'lucide-react';
import { AnimatedOrb, type OrbState } from '../components/chatbot/AnimatedOrb';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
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
  originalTranscript?: string;
  speechLanguage?: string;
}

function containsKannada(text: string): boolean {
  return /[\u0C80-\u0CFF]/u.test(text);
}

const SUGGESTED_QUESTIONS = [
  'What are our standard payment and refund policies?',
  'Are there any exceptions to our approval or discount rules?',
  'What risks or past experiences should we know about key vendors?',
];

export function ChatbotPage() {
  const { user, activeBusiness } = useAuth();
  const { t } = useTranslation();
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const [recording, setRecording] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  const [translationBusy, setTranslationBusy] = useState(false);
  const [translationFailed, setTranslationFailed] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioWarning, setAudioWarning] = useState<string | null>(null);
  const [audioTranscript, setAudioTranscript] = useState('');
  const [audioReviewConfirmed, setAudioReviewConfirmed] = useState(true);
  const [spokenLanguage, setSpokenLanguage] = useState<'kn' | 'en' | 'auto'>('auto');
  const [detectedLanguage, setDetectedLanguage] = useState<'kn' | 'en' | 'mixed' | 'unknown' | null>(null);
  const [retryAudio, setRetryAudio] = useState<{ blob: Blob; filename: string } | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  useEffect(() => () => {
    recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    window.speechSynthesis?.cancel();
  }, []);

  const transcribeAudio = async (blob: Blob, filename: string) => {
    setRetryAudio({ blob, filename });
    setAudioError(null);
    setAudioWarning(null);
    setAudioTranscript('');
    setDetectedLanguage(null);
    setAudioReviewConfirmed(true);
    setTranslationFailed(false);
    if (blob.size > 25 * 1024 * 1024) {
      setAudioError('Audio must be 25 MB or smaller.');
      return;
    }
    setAudioBusy(true);
    try {
      const result = await chatApi.transcribeAudio(blob, filename, spokenLanguage);
      setAudioTranscript(result.original_transcript);
      setDetectedLanguage(result.detected_language);
      setAudioWarning(result.warning);
      setAudioReviewConfirmed(false);
      if (result.blocked) {
        setInput('');
        setAudioError(result.message ?? 'This question cannot be answered for your role.');
        return;
      }
      if (!result.english_question || !result.translation_valid) {
        setInput('');
        setTranslationFailed(true);
        setAudioError(result.translation_error ?? 'Translation failed. Retry translation or enter the English question manually.');
        return;
      }
      setAudioError(null);
      setTranslationFailed(false);
      setInput(result.english_question);
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Unable to transcribe audio.');
    } finally {
      setAudioBusy(false);
    }
  };

  const retryAudioTranslation = async () => {
    if (!audioTranscript || translationBusy) return;
    setTranslationBusy(true);
    setAudioError(null);
    try {
      const language = spokenLanguage === 'auto' && detectedLanguage !== 'en'
        ? detectedLanguage === 'unknown' ? 'auto' : 'kn'
        : spokenLanguage;
      const result = await chatApi.translateAudioTranscript(audioTranscript, language);
      setAudioWarning(result.warning);
      setDetectedLanguage(result.detected_language);
      if (result.blocked) {
        setInput('');
        setTranslationFailed(false);
        setAudioError(result.message ?? 'This question cannot be answered for your role.');
        return;
      }
      if (!result.english_question || !result.translation_valid) {
        setInput('');
        setTranslationFailed(true);
        setAudioError(result.translation_error ?? 'Translation failed. Retry translation or enter the English question manually.');
        return;
      }
      setInput(result.english_question);
      setAudioReviewConfirmed(false);
      setTranslationFailed(false);
      setAudioError(null);
    } catch (err) {
      setTranslationFailed(true);
      setAudioError(err instanceof Error ? err.message : 'Translation failed. Retry translation or enter the English question manually.');
    } finally {
      setTranslationBusy(false);
    }
  };

  const startRecording = async () => {
    setAudioError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error('Audio recording is not supported by this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, preferredType ? { mimeType: preferredType } : undefined);
      recorderRef.current = recorder;
      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const mimeType = recorder.mimeType || 'audio/webm';
        const extension = mimeType.includes('mp4') ? 'm4a' : 'webm';
        void transcribeAudio(new Blob(audioChunksRef.current, { type: mimeType }), `chat-question.${extension}`);
      };
      recorder.start();
      setRecording(true);
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Unable to access the microphone.');
    }
  };

  const speakAnswer = (message: UiMessage) => {
    setSpeechError(null);
    if (!('speechSynthesis' in window)) {
      setSpeechError(t('Speech playback is not supported by this browser.'));
      return;
    }
    if (speakingMessageId === message.id) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
      return;
    }
    const requestedLanguage = message.speechLanguage ?? 'en-US';
    // Chat answers are currently generated in English. Avoid reading English text
    // through a Kannada voice; keep the written answer and use an honest English fallback.
    const language = requestedLanguage.startsWith('kn') ? 'en-US' : requestedLanguage;
    if (requestedLanguage.startsWith('kn')) {
      setSpeechError(t('Kannada answer speech is not available yet. Playing the written English answer aloud.'));
    }
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find((candidate) => candidate.lang.toLowerCase().startsWith(language.slice(0, 2).toLowerCase()));
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message.content);
    utterance.lang = language;
    if (voice) utterance.voice = voice;
    utterance.onend = () => setSpeakingMessageId(null);
    utterance.onerror = () => {
      setSpeakingMessageId(null);
      setSpeechError(t('Could not play this answer aloud.'));
    };
    setSpeakingMessageId(message.id);
    window.speechSynthesis.speak(utterance);
  };

  const sendQuestion = async (
    questionText: string,
    appendUserMessage = true,
    originalTranscript = '',
  ) => {
    const trimmed = questionText.trim();
    if (!trimmed || isLoading) return;
    if (audioTranscript && !audioReviewConfirmed) {
      setAudioWarning('Review the English question and confirm it before sending.');
      return;
    }
    if (audioTranscript && containsKannada(trimmed)) {
      setAudioWarning('Enter or review the question in English before sending.');
      return;
    }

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
        ...(originalTranscript ? { originalTranscript } : {}),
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
        ...(originalTranscript ? { original_question: originalTranscript } : {}),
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
        speechLanguage: containsKannada(originalTranscript || trimmed) ? 'kn-IN' : 'en-US',
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setAudioTranscript('');
      setOrbState('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Unable to reach TACIT assistant.'));
      setLastFailedQuestion(trimmed);
      setOrbState('error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(input, true, audioTranscript);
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
              <h2 className="chatbot-title">{t('TACIT AI Assistant')}</h2>
              <p className="chatbot-subtitle">
                {effectiveOrbState === 'thinking'
                  ? t('Thinking...')
                  : t('Answers grounded strictly in your business’s approved knowledge.')}
              </p>
            </div>
          </div>

          {messages.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {confirmClear ? (
                <>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {t('Clear chat?')}
                  </span>
                  <button
                    type="button"
                    onClick={handleClearConfirmed}
                    className="chatbot-secondary-btn"
                    style={{ color: 'var(--danger-text)' }}
                  >
                    {t('Confirm')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="chatbot-secondary-btn"
                  >
                    {t('Cancel')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="chatbot-secondary-btn"
                >
                  {t('New Conversation')}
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
                {user?.email ? t('Hello, {{name}}', { name: user.email.split('@')[0] }) : t('Welcome to TACIT AI')}
              </h3>
              <p className="chatbot-landing-sub">
                {t('Ask anything about')} {activeBusiness?.name ?? t('your business')}{t(' approved policies, decisions, and operational knowledge.')}
              </p>
            </div>

            <div className="chatbot-suggestions" style={{ width: '100%', maxWidth: 540 }}>
              <span className="chatbot-suggestions-label">{t('Suggested Questions')}</span>
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendQuestion(t(q), true)}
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
                    <div className="chatbot-clarification-tag">{t('Clarification Needed')}</div>
                  )}

                  <div>{msg.content}</div>
                  {isUser && msg.originalTranscript && (
                    <div className="chatbot-original-transcript" lang="kn">
                      Original audio: {msg.originalTranscript}
                    </div>
                  )}
                  {!isUser && !msg.isClarification && (
                    <button
                      type="button"
                      className="chatbot-speak-btn"
                      onClick={() => speakAnswer(msg)}
                      aria-label={t(speakingMessageId === msg.id ? 'Stop answer playback' : 'Play answer aloud')}
                      title={t(speakingMessageId === msg.id ? 'Stop playback' : 'Play answer aloud')}
                    >
                      {speakingMessageId === msg.id ? <VolumeX size={16} /> : <Volume2 size={16} />}
                      <span>{t(speakingMessageId === msg.id ? 'Stop audio' : 'Listen')}</span>
                    </button>
                  )}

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
                  onClick={() => void sendQuestion(lastFailedQuestion, false, audioTranscript)}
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

        {audioTranscript && (
          <div className="chatbot-audio-review" aria-live="polite">
            <strong>{t('Original audio transcript')}</strong>
            {detectedLanguage && <span className="chatbot-detected-language">{t(detectedLanguage === 'kn' ? 'Detected: Kannada' : detectedLanguage === 'en' ? 'Detected: English' : detectedLanguage === 'mixed' ? 'Detected: Mixed Kannada-English' : 'Detected: Unknown')}</span>}
            <p lang={containsKannada(audioTranscript) ? 'kn' : 'en'}>{audioTranscript}</p>
            <span>{t('Review or edit the English question below before sending.')}</span>
            {input.trim() && (
              <button
                type="button"
                className="chatbot-audio-btn"
                disabled={audioReviewConfirmed || isLoading}
                onClick={() => setAudioReviewConfirmed(true)}
              >
                {audioReviewConfirmed ? t('Question reviewed') : t('Confirm reviewed question')}
              </button>
            )}
            {translationFailed && (
              <button
                type="button"
                className="chatbot-audio-btn"
                disabled={translationBusy || audioBusy || isLoading}
                onClick={() => void retryAudioTranslation()}
              >
                {translationBusy ? t('Retrying translation...') : t('Retry translation')}
              </button>
            )}
          </div>
        )}
        {recording && <div className="chatbot-audio-status" role="status">{t('Recording your question…')}</div>}
        {audioBusy && <div className="chatbot-audio-status" role="status"><Loader2 size={16} className="spin" /> {t('Uploading and transcribing audio…')}</div>}
        {translationBusy && <div className="chatbot-audio-status" role="status"><Loader2 size={16} className="spin" /> {t('Retrying translation...')}</div>}
        {audioError && <div className="chatbot-audio-error" role="alert">{t(audioError)}</div>}
        {audioWarning && (
          <div className="chatbot-audio-warning" role="status">
            {audioWarning.split(' | ').map((warning) => t(warning)).join(' ')}
          </div>
        )}
        {speechError && <div className="chatbot-audio-error" role="alert">{t(speechError)}</div>}

        <form onSubmit={handleSubmit} className="chatbot-input-bar">
          <div className="chatbot-audio-controls">
            <div className="chatbot-language-options" role="group" aria-label={t('Spoken language')}>
              <span>{t('Spoken language')}</span>
              {([
                ['kn', t('Kannada')],
                ['en', t('English')],
                ['auto', t('Auto / Mixed')],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`chatbot-language-option ${spokenLanguage === value ? 'selected' : ''}`}
                  aria-pressed={spokenLanguage === value}
                  disabled={audioBusy || recording || isLoading}
                  onClick={() => setSpokenLanguage(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {!recording ? (
              <button type="button" className="chatbot-audio-btn" disabled={audioBusy || isLoading} onClick={() => void startRecording()}>
                <Mic size={16} /> {t('Record question')}
              </button>
            ) : (
              <button type="button" className="chatbot-audio-btn recording" onClick={() => { recorderRef.current?.stop(); setRecording(false); }}>
                <Square size={15} /> {t('Stop recording')}
              </button>
            )}
            <label className="chatbot-audio-btn upload">
              <Upload size={16} /> {t('Upload audio')}
              <input
                type="file"
                accept="audio/mpeg,audio/wav,audio/mp4,audio/webm,audio/ogg,audio/flac,.mp3,.wav,.m4a,.mp4,.webm,.ogg,.flac"
                hidden
                disabled={audioBusy || isLoading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void transcribeAudio(file, file.name);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            {retryAudio && audioError && !translationFailed && (
              <button type="button" className="chatbot-audio-btn" disabled={audioBusy} onClick={() => void transcribeAudio(retryAudio.blob, retryAudio.filename)}>{t('Retry transcription')}</button>
            )}
          </div>
          <textarea
            rows={2}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setAudioError(null);
              if (audioTranscript) {
                setAudioReviewConfirmed(!containsKannada(e.target.value));
                setTranslationFailed(false);
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder={t('Ask a question... (Enter to send, Shift+Enter for new line)')}
            maxLength={1500}
            aria-label={t('Ask TACIT a question')}
            className="chatbot-textarea"
          />
          <button
            type="submit"
            disabled={isLoading || audioBusy || !input.trim() || (Boolean(audioTranscript) && !audioReviewConfirmed)}
            className="chatbot-send-btn"
          >
            {isLoading ? t('Sending...') : t('Send')}
          </button>
          <span className="chatbot-audio-hint">{t('English, Kannada, and mixed Kannada-English questions are supported.')}</span>
        </form>
      </div>
    </AppShell>
  );
}
