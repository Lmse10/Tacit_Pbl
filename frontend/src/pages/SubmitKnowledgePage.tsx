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

  const canSubmit = role === 'owner' || role === 'successor';
  const selectedSourceOption = SOURCE_TYPE_OPTIONS.find(
    (opt) => opt.value === sourceType
  );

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

    setSubmitting(true);
    setResult(null);

    try {
      const response = await knowledgeApi.submit({
        source_type: sourceType,
        raw_text: rawText.trim(),
      });
      setResult(response);
      setRawText('');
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

  return (
    <AppShell title="Submit Knowledge">
      <div className="dashboard-stack">
        {/* Submission Form Card */}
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

          <form onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label className="form-label" htmlFor="source-type">
                Source Type
              </label>
              <select
                id="source-type"
                className="form-select"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as SourceType)}
                disabled={submitting || !canSubmit}
              >
                {SOURCE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} ({option.value})
                  </option>
                ))}
              </select>
              {selectedSourceOption && (
                <span className="form-hint">{selectedSourceOption.hint}</span>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="raw-text">
                Knowledge Text
              </label>
              <textarea
                id="raw-text"
                className="form-textarea"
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
        </section>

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
