import { useState, type FormEvent } from 'react';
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
import { knowledgeApi } from '../services';
import type { KnowledgeRecord, KnowledgeSubmissionResponse } from '../types';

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

  const [sourceType, setSourceType] = useState<SourceType>('text');
  const [rawText, setRawText] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<KnowledgeSubmissionResponse | null>(null);

  // Conversational capture state
  const [captureActive, setCaptureActive] = useState(false);
  const [capturedRawText, setCapturedRawText] = useState('');
  const [qaHistory, setQaHistory] = useState<{ question: string; answer: string }[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<string | null>(null);
  const [followUpAnswer, setFollowUpAnswer] = useState('');

  const canSubmit = role === 'owner' || role === 'successor';
  const selectedSourceOption = SOURCE_TYPE_OPTIONS.find(
    (opt) => opt.value === sourceType
  );

  const finalizeCapture = async (
    baseText: string,
    history: { question: string; answer: string }[]
  ) => {
    const response = await knowledgeApi.captureComplete({
      source_type: sourceType,
      raw_text: baseText,
      qa_history: history,
    });
    setResult(response);
    setCaptureActive(false);
    setCurrentQuestion(null);
    setQaHistory([]);
    setCapturedRawText('');
    setRawText('');
    setFollowUpAnswer('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    setValidationError(null);
    setSubmitError(null);

    if (!canSubmit) {
      setSubmitError(
        'Only business owners and successors are permitted to submit knowledge.'
      );
      return;
    }

    if (!rawText.trim()) {
      setValidationError('Please enter business knowledge text before submitting.');
      return;
    }

    const trimmed = rawText.trim();
    setSubmitting(true);
    setResult(null);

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
        await finalizeCapture(trimmed, []);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Knowledge submission or extraction failed.'
      );
    } finally {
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
        <div className="submit-workspace-grid">
          {/* Left Column: Input Workspace */}
          <section className="card">
          <div className="placeholder-header">
            <div>
              <h2 className="placeholder-title">Submit Business Knowledge</h2>
              <p className="placeholder-subtitle">
                Enter operational knowledge, decisions, or lessons learned
                {activeBusiness ? ` for ${activeBusiness.name}` : ''}. Submitting
                saves your source and automatically extracts structured records via AI
                for owner review.
              </p>
            </div>
            {role && <span className="role-badge">{role}</span>}
          </div>

          {!canSubmit && (
            <div className="alert alert-warning" style={{ marginBottom: 20 }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Your current role ({role ?? 'unknown'}) cannot submit knowledge. Only
                business <strong>owner</strong> and <strong>successor</strong> roles
                are authorized.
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
                  Follow-up {qaHistory.length + 1} of 3
                </span>
                <p style={{ margin: '6px 0 0', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {currentQuestion}
                </p>
              </div>

              {qaHistory.length > 0 && (
                <div style={{ marginBottom: 12, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {qaHistory.map((item, idx) => (
                    <div key={idx} style={{ marginBottom: 4 }}>
                      <strong>Q:</strong> {item.question} — <strong>A:</strong> {item.answer}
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
                  placeholder="Type your answer, or click Skip / Finish & Extract..."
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
                      <Loader2 size={16} className="spin" /> Processing...
                    </>
                  ) : (
                    'Send Answer'
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting}
                  onClick={() => void handleFollowUpSubmit('Skip')}
                >
                  Skip Question
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submitting}
                  onClick={() => void handleFinishNow()}
                >
                  Finish &amp; Extract Now
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="source-type">
                Source Type
              </label>
              <div className="source-pill-group" role="group" aria-label="Source Type">
                {SOURCE_TYPE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    disabled={submitting || !canSubmit}
                    onClick={() => setSourceType(option.value)}
                    className={`source-pill-btn ${sourceType === option.value ? 'active' : ''}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {selectedSourceOption && (
                <span className="form-hint">{selectedSourceOption.hint}</span>
              )}
            </div>

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="form-label" htmlFor="raw-text">
                  Knowledge Text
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
                placeholder="Example: Whenever a key customer places an urgent order, we prioritize fulfillment. However, if stock is unavailable, we inform them before accepting the order."
                disabled={submitting || !canSubmit}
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
                    <span>Submitting &amp; Extracting...</span>
                  </>
                ) : (
                  <>
                    <FilePlus2 size={16} />
                    <span>Submit &amp; Extract Knowledge</span>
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
        <aside className="card" aria-label="How knowledge capture works">
          <h3 style={{ margin: '0 0 12px', fontSize: '1rem', fontWeight: 600 }}>
            How it works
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
              <strong style={{ color: 'var(--text-primary)' }}>Save source:</strong> Your
              original note is preserved unchanged in <code>knowledge_sources</code>.
            </li>
            <li>
              <strong style={{ color: 'var(--text-primary)' }}>AI extraction:</strong>{' '}
              TACIT asks targeted follow-ups if key details are missing, then extracts
              structured records.
            </li>
            <li>
              <strong style={{ color: 'var(--text-primary)' }}>Owner review:</strong>{' '}
              Extracted records stay <code>pending</code> until approved by the owner.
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
              Writing tips
            </strong>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
              <li>Include specific thresholds, quantities, or timelines.</li>
              <li>Mention exceptions and why the rule exists.</li>
              <li>Name relevant customers, suppliers, or products clearly.</li>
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
                <strong>{result.message}</strong>
                <div style={{ marginTop: 4, fontSize: '0.84rem' }}>
                  Source ID: <code>{result.source_id}</code> &bull; Extracted:{' '}
                  <strong>{result.extraction_count}</strong> &bull; Saved:{' '}
                  <strong>{result.saved_count}</strong> (status: pending approval)
                </div>
              </div>
              {role === 'owner' && result.saved_count > 0 && (
                <Link to="/approvals" className="btn btn-outline">
                  Review in Approval Queue
                </Link>
              )}
            </div>

            <div className="section-header">
              <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={18} color="var(--accent-primary)" />
                <span>Extracted Knowledge Records ({result.records.length})</span>
              </h3>
            </div>

            {result.records.length === 0 ? (
              <div className="empty-state">
                Your source was saved (ID: <code>{result.source_id}</code>), but no
                distinct business decisions or rules were extracted from the text.
              </div>
            ) : (
              <div className="extracted-grid">
                {result.records.map((record, index) => (
                  <article key={record.id} className="extracted-record-card">
                    <div className="extracted-record-header">
                      <div>
                        <h4 className="extracted-record-title">
                          {record.title || `Extracted Record #${index + 1}`}
                        </h4>
                        <div className="activity-item-meta" style={{ marginTop: 4 }}>
                          {record.category && (
                            <span className="endpoint-chip">{record.category}</span>
                          )}
                          <span>ID: {record.id}</span>
                        </div>
                      </div>
                      <span className="status-badge status-pending">
                        {record.verification_status}
                      </span>
                    </div>

                    <div className="extracted-fields">
                      {RECORD_DETAIL_FIELDS.map(({ key, label }) => {
                        const value = record[key];
                        if (!value || typeof value !== 'string') return null;
                        return (
                          <div key={key}>
                            <div className="extracted-field-label">{label}</div>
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
