import { useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FilePlus2,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { knowledgeApi } from '../services';
import { ApiError } from '../lib/apiClient';
import type { DuplicateKnowledge, KnowledgeRecord, KnowledgeSubmissionResponse } from '../types';

type SourceType = 'text' | 'voice' | 'document';

const SOURCE_TYPE_OPTIONS: { value: SourceType; label: string; hint: string }[] = [
  {
    value: 'text',
    label: 'Text Note',
    hint: 'Direct written business rules, decisions, or operational notes.',
  },
  {
    value: 'voice',
    label: 'Voice Transcript',
    hint: 'Paste a transcript from a voice memo or recorded conversation.',
  },
  {
    value: 'document',
    label: 'Document Excerpt',
    hint: 'Paste text copied from an SOP, email, or business document.',
  },
];

const RECORD_DETAIL_FIELDS: { key: keyof KnowledgeRecord; label: string }[] = [
  { key: 'decision', label: 'Decision / Rule' },
  { key: 'reason', label: 'Reason' },
  { key: 'condition_text', label: 'Condition' },
  { key: 'exception_text', label: 'Exception' },
  { key: 'previous_experience', label: 'Previous Experience' },
  { key: 'risk', label: 'Risk' },
  { key: 'advice', label: 'Advice' },
  { key: 'related_entity', label: 'Related Entity' },
];

export function SubmitKnowledgePage() {
  const { role, activeBusiness } = useAuth();
  const { t } = useTranslation();

  const [sourceType, setSourceType] = useState<SourceType>('text');
  const [rawText, setRawText] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<DuplicateKnowledge | null>(null);
  const [pendingDuplicateText, setPendingDuplicateText] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [result, setResult] = useState<KnowledgeSubmissionResponse | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [translationBusy, setTranslationBusy] = useState(false);
  const [translationFailed, setTranslationFailed] = useState(false);
  const [recording, setRecording] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioWarning, setAudioWarning] = useState<string | null>(null);
  const [transcriptLanguage, setTranscriptLanguage] = useState<'english' | 'kannada' | 'mixed' | 'uncertain' | null>(null);
  const [originalTranscript, setOriginalTranscript] = useState('');
  const [englishTranslation, setEnglishTranslation] = useState('');
  const [retryAudio, setRetryAudio] = useState<{ blob: Blob; filename: string } | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Conversational capture state
  const [captureActive, setCaptureActive] = useState(false);
  const [capturedRawText, setCapturedRawText] = useState('');
  const [qaHistory, setQaHistory] = useState<{ question: string; answer: string }[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<string | null>(null);
  const [followUpAnswer, setFollowUpAnswer] = useState('');

  const canSubmit = role === 'owner' || role === 'successor';
  const transcribeAudio = async (blob: Blob, filename: string) => {
    setRetryAudio({ blob, filename });
    setAudioError(null);
    setAudioWarning(null);
    setTranslationFailed(false);
    if (blob.size > 25 * 1024 * 1024) {
      setAudioError('Audio must be 25 MB or smaller.');
      return;
    }
    setAudioBusy(true);
    try {
      const response = await knowledgeApi.transcribeAudio(blob, filename);
      setOriginalTranscript(response.original_transcript);
      setEnglishTranslation(response.english_translation);
      setRawText(response.english_translation);
      setTranscriptLanguage(response.language);
      setTranslationFailed(!response.translation_valid);
      setAudioError(response.translation_error ?? null);
      setAudioWarning(response.warning
        ? response.warning.split(' | ').map((warning) => t(warning)).join(' ')
        : null);
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : 'Transcription failed.');
    } finally {
      setAudioBusy(false);
    }
  };

  const retryAudioTranslation = async () => {
    if (!originalTranscript || translationBusy) return;
    setTranslationBusy(true);
    setAudioError(null);
    try {
      const language = transcriptLanguage === 'english' ? 'en' : 'kn';
      const response = await knowledgeApi.translateAudioTranscript(originalTranscript, language);
      setEnglishTranslation(response.english_translation);
      setRawText(response.english_translation);
      setTranscriptLanguage(response.language);
      setTranslationFailed(!response.translation_valid);
      setAudioError(response.translation_error ?? null);
      setAudioWarning(response.warning
        ? response.warning.split(' | ').map((warning) => t(warning)).join(' ')
        : null);
    } catch (error) {
      setTranslationFailed(true);
      setAudioError(error instanceof Error ? error.message : 'Translation failed. Retry translation or enter the English text manually.');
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
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
        void transcribeAudio(blob, `recording.${extension}`);
      };
      recorder.start();
      setRecording(true);
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : 'Unable to access microphone.');
    }
  };
  const selectedSourceOption = SOURCE_TYPE_OPTIONS.find(
    (opt) => opt.value === sourceType
  );

  const finalizeCapture = async (
    baseText: string,
    history: { question: string; answer: string }[],
    permitDuplicate = allowDuplicate
  ) => {
    const response = await knowledgeApi.captureComplete({
      source_type: sourceType,
      raw_text: baseText,
      qa_history: history,
      ...(originalTranscript ? { original_transcript: originalTranscript } : {}),
      allow_duplicate: permitDuplicate,
    });
    setResult(response);
    setCaptureActive(false);
    setCurrentQuestion(null);
    setQaHistory([]);
    setCapturedRawText('');
    setRawText('');
    setFollowUpAnswer('');
  };

  const startSubmissionFlow = async (trimmed: string, permitDuplicate: boolean) => {
    setAllowDuplicate(permitDuplicate);
    setSubmitting(true);
    setResult(null);
    setSubmitError(null);
    try {
      const analysis = await knowledgeApi.captureAnalyze({
        source_type: sourceType,
        raw_text: trimmed,
        qa_history: [],
      });
      if (analysis.needs_clarification && analysis.follow_up_question) {
        setCapturedRawText(trimmed);
        setQaHistory([]);
        setCurrentQuestion(analysis.follow_up_question);
        setCaptureActive(true);
      } else {
        await finalizeCapture(trimmed, [], permitDuplicate);
      }
    } catch (err) {
      const payload = err instanceof ApiError ? err.payload : null;
      const detail = typeof payload === 'object' && payload !== null && 'detail' in payload
        ? (payload as { detail?: unknown }).detail : null;
      const duplicate = typeof detail === 'object' && detail !== null && 'duplicate' in detail
        ? (detail as { duplicate?: DuplicateKnowledge }).duplicate : null;
      if (duplicate) {
        setDuplicateWarning(duplicate);
        setPendingDuplicateText(trimmed);
      } else {
        setSubmitError(
          err instanceof Error ? err.message : 'Knowledge submission or extraction failed.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setValidationError(null);
    setSubmitError(null);
    if (!canSubmit) {
      setSubmitError('Only business owners and successors are permitted to submit knowledge.');
      return;
    }
    if (!rawText.trim()) {
      setValidationError('Please enter business knowledge text before submitting.');
      return;
    }

    const trimmed = rawText.trim();
    setSubmitting(true);
    setAllowDuplicate(false);
    try {
      const { duplicate } = await knowledgeApi.checkDuplicate(trimmed);
      if (duplicate) {
        setDuplicateWarning(duplicate);
        setPendingDuplicateText(trimmed);
        setSubmitting(false);
        return;
      }
      await startSubmissionFlow(trimmed, false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to check for duplicate knowledge.');
      setSubmitting(false);
    }
  };

  const handleFollowUpSubmit = async (answerText: string) => {
    if (submitting || !currentQuestion) return;
    setSubmitting(true);
    setSubmitError(null);

    const updatedHistory = [
      ...qaHistory,
      { question: currentQuestion, answer: answerText.trim() || 'Skip' },
    ];
    setQaHistory(updatedHistory);
    setFollowUpAnswer('');

    try {
      const analysis = await knowledgeApi.captureAnalyze({
        source_type: sourceType,
        raw_text: capturedRawText,
        qa_history: updatedHistory,
      });

      if (analysis.needs_clarification && analysis.follow_up_question) {
        setCurrentQuestion(analysis.follow_up_question);
      } else {
        await finalizeCapture(capturedRawText, updatedHistory);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Failed to process follow-up.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinishNow = async () => {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await finalizeCapture(capturedRawText, qaHistory);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Failed to complete extraction.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell title="Submit Knowledge">
      <div className="dashboard-stack">
        {duplicateWarning && (
          <div className="modal-backdrop" role="presentation">
            <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="duplicate-warning-title">
              <div className="modal-header"><h2 className="modal-title" id="duplicate-warning-title">{t('This knowledge appears to have been submitted previously.')}</h2></div>
              <p>{t('Would you like to proceed with this submission?')}</p>
              <dl>
                <dt>{t('Existing knowledge')}</dt>
                <dd>{duplicateWarning.title || t('Untitled Knowledge Record')}</dd>
                <dt>{t('Preview')}</dt>
                <dd>{duplicateWarning.preview}</dd>
                <dt>{t('Original submission')}</dt>
                <dd>{duplicateWarning.submitted_at ? new Date(duplicateWarning.submitted_at).toLocaleString() : t('Date unavailable')}</dd>
                <dt>{t('Status')}</dt>
                <dd>{t(duplicateWarning.status === 'pending' ? 'Pending' : 'Approved')}</dd>
                <dt>{t('Match')}</dt>
                <dd>{t(duplicateWarning.match_type === 'exact' ? 'Exact match' : 'Normalized match')}</dd>
              </dl>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => { setDuplicateWarning(null); setPendingDuplicateText(''); }}>{t('Keep Existing')}</button>
                <button type="button" className="btn btn-primary" disabled={submitting} onClick={() => { const text = pendingDuplicateText; setDuplicateWarning(null); setPendingDuplicateText(''); void startSubmissionFlow(text, true); }}>{t('Submit Separately')}</button>
              </div>
            </section>
          </div>
        )}
        <div className="submit-workspace-grid">
          {/* Left Column: Input Workspace */}
          <section className="card">
          <div className="placeholder-header">
            <div>
              <h2 className="placeholder-title">{t('Submit Business Knowledge')}</h2>
              <p className="placeholder-subtitle">
                {t('Enter operational knowledge, decisions, or lessons learned')}
                {activeBusiness ? ` ${t('for')} ${activeBusiness.name}` : ''}. {t('Submitting saves your source and automatically extracts structured records via AI for owner review.')}
              </p>
            </div>
            {role && <span className="role-badge">{t(role)}</span>}
          </div>

          {!canSubmit && (
            <div className="alert alert-warning" style={{ marginBottom: 20 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {t('Your current role')} ({role ? t(role) : t('unknown')}) {t('cannot submit knowledge. Only business')} <strong>{t('owner')}</strong> {t('and')} <strong>{t('successor')}</strong> {t('roles are authorized.')}
              </span>
            </div>
          )}

          {submitError && (
            <div className="alert alert-danger" role="alert" style={{ marginBottom: 20 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{submitError}</span>
            </div>
          )}

          {captureActive && currentQuestion ? (
            <div className="card" style={{ background: 'var(--bg-app)', marginBottom: 16 }}>
              <div style={{ marginBottom: 12 }}>
                <span className="role-badge" style={{ marginBottom: 8, display: 'inline-block' }}>
                  {t('Follow-up {{current}} of 3', { current: qaHistory.length + 1 })}
                </span>
                <p style={{ margin: '6px 0 0', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {currentQuestion}
                </p>
              </div>

              {qaHistory.length > 0 && (
                <div style={{ marginBottom: 12, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {qaHistory.map((item, idx) => (
                    <div key={idx} style={{ marginBottom: 4 }}>
                      <strong>{t('Q:')}</strong> {item.question} — <strong>{t('A:')}</strong> {item.answer}
                    </div>
                  ))}
                </div>
              )}

              <div className="form-group">
                <textarea
                  className="form-textarea"
                  rows={2}
                  value={followUpAnswer}
                  onChange={(e) => setFollowUpAnswer(e.target.value)}
                  placeholder={t('Type your answer, or click Skip / Finish & Extract...')}
                  disabled={submitting}
                />
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={submitting || !followUpAnswer.trim()}
                  onClick={() => void handleFollowUpSubmit(followUpAnswer)}
                >
                  {submitting ? (
                    <>
                        <Loader2 size={16} className="spin" /> {t('Processing...')}
                    </>
                  ) : (
                    t('Send Answer')
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting}
                  onClick={() => void handleFollowUpSubmit('Skip')}
                >
                  {t('Skip Question')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting}
                  onClick={() => void handleFinishNow()}
                >
                  {t('Finish & Extract Now')}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="source-type">
                {t('Source Type')}
              </label>
              <div className="source-pill-group" role="group" aria-label={t('Source Type')}>
                {SOURCE_TYPE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    disabled={submitting || !canSubmit}
                    onClick={() => {
                      setSourceType(option.value);
                      if (option.value !== 'voice') {
                        setOriginalTranscript('');
                        setEnglishTranslation('');
                        setRetryAudio(null);
                      }
                    }}
                    className={`source-pill-btn ${sourceType === option.value ? 'active' : ''}`}
                  >
                    {t(option.label)}
                  </button>
                ))}
              </div>
              {selectedSourceOption && (
                <span className="form-hint">{t(selectedSourceOption.hint)}</span>
              )}
            </div>

            {sourceType === 'voice' && (
              <div className="card" style={{ background: 'var(--bg-app)', marginBottom: 16 }}>
                <label className="form-label">{t('Audio knowledge')}</label>
                <p className="form-hint">{t('Record English, Kannada, or mixed speech, or upload an audio file (maximum 25 MB).')}</p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '10px 0' }}>
                  {!recording ? (
                    <button type="button" className="btn btn-secondary" disabled={audioBusy || submitting || !canSubmit} onClick={() => void startRecording()}>{t('Record audio')}</button>
                  ) : (
                    <button type="button" className="btn btn-primary" onClick={() => { recorderRef.current?.stop(); setRecording(false); }}>{t('Stop recording')}</button>
                  )}
                  <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                    {audioBusy ? <><Loader2 size={16} className="spin" /> {t('Processing audio…')}</> : t('Upload audio')}
                    <input type="file" accept="audio/mpeg,audio/wav,audio/mp4,audio/webm,audio/ogg,audio/flac,.mp3,.wav,.m4a,.mp4,.webm,.ogg,.flac" hidden disabled={audioBusy || submitting || !canSubmit} onChange={(event) => { const file = event.target.files?.[0]; if (file) void transcribeAudio(file, file.name); event.currentTarget.value = ''; }} />
                  </label>
                  {retryAudio && audioError && !translationFailed && <button type="button" className="btn btn-outline" disabled={audioBusy} onClick={() => void transcribeAudio(retryAudio.blob, retryAudio.filename)}>{t('Retry transcription')}</button>}
                  {translationFailed && originalTranscript && <button type="button" className="btn btn-outline" disabled={translationBusy || audioBusy} onClick={() => void retryAudioTranslation()}>{translationBusy ? t('Retrying translation...') : t('Retry translation as Kannada')}</button>}
                </div>
                {recording && <p role="status">{t('Recording… select Stop recording when finished.')}</p>}
                {audioBusy && <p role="status">{t('Uploading and transcribing audio…')}</p>}
                {translationBusy && <p role="status">{t('Retrying translation...')}</p>}
                {audioError && <div className="alert alert-danger" role="alert"><AlertCircle size={18} />{t(audioError)}</div>}
                {audioWarning && <div className="alert alert-warning" role="status"><AlertCircle size={18} />{t(audioWarning)}</div>}
                {originalTranscript && <div className="form-group"><label className="form-label">{t('Original transcript')}{transcriptLanguage ? ` (${t(transcriptLanguage)})` : ''}</label><p lang={transcriptLanguage === 'kannada' || (transcriptLanguage === 'mixed' && /[\u0C80-\u0CFF]/u.test(originalTranscript)) ? 'kn' : 'en'} style={{ whiteSpace: 'pre-wrap' }}>{originalTranscript}</p></div>}
                {originalTranscript && <div className="form-group"><label className="form-label" htmlFor="english-translation">{t('Reviewed English text (edit before extraction)')}</label><p className="form-hint">{t('Check customer names and every financial amount before submitting.')}</p><textarea id="english-translation" className="form-textarea" rows={4} value={englishTranslation} disabled={submitting} onChange={(event) => { setEnglishTranslation(event.target.value); setRawText(event.target.value); setTranslationFailed(false); setAudioError(null); }} /></div>}
              </div>
            )}

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="form-label" htmlFor="raw-text">
                  {t('Knowledge Text')}
                </label>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {rawText.length} characters
                </span>
              </div>
              <textarea
                id="raw-text"
                className="form-textarea"
                rows={7}
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  if (validationError && e.target.value.trim()) {
                    setValidationError(null);
                  }
                }}
                placeholder={t('Example: Whenever a key customer places an urgent order, we prioritize fulfillment. However, if stock is unavailable, we inform them before accepting the order.')}
                disabled={submitting || audioBusy || !canSubmit}
              />
              {validationError && (
                <span style={{ fontSize: '0.82rem', color: 'var(--danger-text)' }}>
                  {validationError}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting || !canSubmit}
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="spin" />
                    <span>{t('Submitting & Extracting...')}</span>
                  </>
                ) : (
                  <>
                    <FilePlus2 size={16} />
                    <span>{t('Submit & Extract Knowledge')}</span>
                  </>
                )}
              </button>

              {submitting && (
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Saving source and extracting structured records with AI. Please do not
                  navigate away.
                </span>
              )}
            </div>
            </form>
          )}
        </section>

        {/* Right Column: How It Works */}
        <aside className="card" aria-label={t('How knowledge capture works')}>
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 600 }}>
            {t('How it works')}
          </h3>
          <ol
            style={{
              margin: '0 0 18px',
              paddingLeft: 18,
              display: 'grid',
              gap: 10,
              fontSize: '0.86rem',
              color: 'var(--text-secondary)',
            }}
          >
            <li>
              <strong style={{ color: 'var(--text-primary)' }}>{t('Save source:')}</strong> {t('Your original note is preserved unchanged in')} <code>knowledge_sources</code>.
            </li>
            <li>
              <strong style={{ color: 'var(--text-primary)' }}>{t('AI extraction:')}</strong>{' '}
              {t('TACIT asks targeted follow-ups if key details are missing, then extracts structured records.')}
            </li>
            <li>
              <strong style={{ color: 'var(--text-primary)' }}>{t('Owner review:')}</strong>{' '}
              {t('Extracted records stay pending until approved by the owner.')}
            </li>
          </ol>

          <div
            style={{
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: 14,
              fontSize: '0.83rem',
              color: 'var(--text-muted)',
            }}
          >
            <strong style={{ display: 'block', marginBottom: 6, color: 'var(--text-primary)' }}>
              {t('Writing tips')}
            </strong>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
              <li>{t('Include specific thresholds, quantities, or timelines.')}</li>
              <li>{t('Mention exceptions and why the rule exists.')}</li>
              <li>{t('Name relevant customers, suppliers, or products clearly.')}</li>
            </ul>
          </div>
        </aside>
        </div>

        {/* Submission & Extraction Results */}
        {result && (
          <section className="card">
            <div className="alert alert-success" style={{ marginBottom: 20 }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ flex: 1 }}>
                <strong>{t(result.message)}</strong>
                <div style={{ marginTop: 4, fontSize: '0.84rem' }}>
                  {t('Source ID:')} <code>{result.source_id}</code> &bull; {t('Extracted:')}{' '}
                  <strong>{result.extraction_count}</strong> &bull; Saved:{' '}
                  <strong>{result.saved_count}</strong> ({t('status: pending approval')})
                </div>
              </div>
              {role === 'owner' && result.saved_count > 0 && (
                <Link to="/approvals" className="btn btn-outline">
                  {t('Review in Approval Queue')}
                </Link>
              )}
            </div>

            <div className="section-header">
              <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={18} color="var(--accent-primary)" />
                <span>{t('Extracted Knowledge Records ({{count}})', { count: result.records.length })}</span>
              </h3>
            </div>

            {result.records.length === 0 ? (
              <div className="empty-state">
                {t('Your source was saved (ID:')} <code>{result.source_id}</code>{t('), but no distinct business decisions or rules were extracted from the text.')}
              </div>
            ) : (
              <div className="extracted-grid">
                {result.records.map((record, index) => (
                  <article key={record.id} className="extracted-record-card">
                    <div className="extracted-record-header">
                      <div>
                        <h4 className="extracted-record-title">
                          {record.title || t('Extracted Record #{{number}}', { number: index + 1 })}
                        </h4>
                        <div className="activity-item-meta" style={{ marginTop: 4 }}>
                          {record.category && (
                            <span className="endpoint-chip">{record.category}</span>
                          )}
                          <span>{t('ID:')} {record.id}</span>
                        </div>
                      </div>
                      <span className="status-badge status-pending">
                        {t(record.verification_status)}
                      </span>
                    </div>

                    <div className="extracted-fields">
                      {RECORD_DETAIL_FIELDS.map(({ key, label }) => {
                        const value = record[key];
                        if (!value || typeof value !== 'string') return null;
                        return (
                          <div key={key}>
                            <div className="extracted-field-label">{t(label)}</div>
                            <div className="extracted-field-value">{value}</div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
