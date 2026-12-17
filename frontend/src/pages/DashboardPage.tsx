import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  FilePlus2,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { useAuth } from '../context/AuthContext';
import { approvalApi, knowledgeApi } from '../services';
import type { BusinessEntity, KnowledgeRecord } from '../types';

function formatDate(isoString: string | null): string {
  if (!isoString) return 'Unknown date';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function DashboardPage() {
  const { activeBusiness, role, user } = useAuth();

  const [approvedRecords, setApprovedRecords] = useState<KnowledgeRecord[]>([]);
  const [pendingRecords, setPendingRecords] = useState<KnowledgeRecord[]>([]);
  const [entities, setEntities] = useState<BusinessEntity[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const isOwner = role === 'owner';

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [approvedRes, entitiesRes, pendingRes] = await Promise.all([
        knowledgeApi.getApproved(),
        knowledgeApi.getEntities(),
        isOwner ? approvalApi.getPending() : Promise.resolve(null),
      ]);

      setApprovedRecords(approvedRes.records ?? []);
      setEntities(entitiesRes.entities ?? []);
      setPendingRecords(pendingRes?.records ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load dashboard data.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const verifiedEntitiesCount = useMemo(
    () => entities.filter((e) => e.verification_status === 'verified').length,
    [entities]
  );

  const recentActivity = useMemo(() => {
    const byId = new Map<string, KnowledgeRecord>();
    for (const record of [...pendingRecords, ...approvedRecords]) {
      if (!byId.has(record.id)) {
        byId.set(record.id, record);
      }
    }

    return Array.from(byId.values())
      .sort((a, b) => {
        const timeA = new Date(a.updated_at || a.created_at).getTime();
        const timeB = new Date(b.updated_at || b.created_at).getTime();
        return timeB - timeA;
      })
      .slice(0, 6);
  }, [approvedRecords, pendingRecords]);

  return (
    <AppShell title="Dashboard">
      <div className="dashboard-stack">
        {/* Hero / Business Header */}
        <section className="card dashboard-hero">
          <div>
            <h2 className="dashboard-hero-title">
              {activeBusiness ? activeBusiness.name : 'Your Business Workspace'}
            </h2>
            <div className="dashboard-hero-meta">
              {role && <span className="role-badge">{role}</span>}
              {activeBusiness?.business_type && (
                <span>{activeBusiness.business_type}</span>
              )}
              {user?.email && <span>Signed in as {user.email}</span>}
            </div>
            {activeBusiness?.description && (
              <p
                style={{
                  margin: '10px 0 0',
                  color: 'var(--text-secondary)',
                  fontSize: '0.9rem',
                }}
              >
                {activeBusiness.description}
              </p>
            )}
          </div>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void loadDashboard()}
            disabled={loading}
          >
            <RefreshCw size={16} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </section>

        {/* Error Banner */}
        {error && (
          <div className="alert alert-danger" role="alert">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ flex: 1 }}>
              <strong>Unable to load dashboard metrics:</strong> {error}
            </div>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void loadDashboard()}
            >
              Retry
            </button>
          </div>
        )}

        {/* Metrics Grid */}
        <section className="stats-grid" aria-label="Knowledge summary metrics">
          <div className="stat-card">
            <div className="stat-card-header">
              <span>Approved Knowledge</span>
              <span className="stat-icon stat-icon-indigo">
                <CheckCircle2 size={18} />
              </span>
            </div>
            {loading ? (
              <div className="skeleton-line" style={{ width: '45%', height: 32 }} />
            ) : (
              <div className="stat-value">{approvedRecords.length}</div>
            )}
            <div className="stat-subtext">
              Verified records available in the knowledge base
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-card-header">
              <span>Pending Approvals</span>
              <span className="stat-icon stat-icon-amber">
                <Clock size={18} />
              </span>
            </div>
            {loading ? (
              <div className="skeleton-line" style={{ width: '45%', height: 32 }} />
            ) : isOwner ? (
              <div className="stat-value">{pendingRecords.length}</div>
            ) : (
              <div className="stat-value" style={{ fontSize: '1.25rem', paddingTop: 6 }}>
                Owner only
              </div>
            )}
            <div className="stat-subtext">
              {isOwner
                ? 'New submissions and revisions awaiting review'
                : 'Approval queue is restricted to business owners'}
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-card-header">
              <span>Verified Entities</span>
              <span className="stat-icon stat-icon-emerald">
                <Building2 size={18} />
              </span>
            </div>
            {loading ? (
              <div className="skeleton-line" style={{ width: '45%', height: 32 }} />
            ) : (
              <div className="stat-value">{verifiedEntitiesCount}</div>
            )}
            <div className="stat-subtext">
              {isOwner && !loading
                ? `Out of ${entities.length} total business entities`
                : 'Verified customers, suppliers, and products'}
            </div>
          </div>
        </section>

        {/* Recent Activity & Navigation Shortcuts */}
        <section className="dashboard-grid">
          <div className="card">
            <div className="section-header">
              <h3 className="section-title">Recent Knowledge Activity</h3>
              <Link
                to="/knowledge"
                style={{
                  fontSize: '0.85rem',
                  fontWeight: 500,
                  color: 'var(--accent-primary)',
                }}
              >
                View all
              </Link>
            </div>

            {loading ? (
              <div className="activity-list">
                {[1, 2, 3].map((item) => (
                  <div key={item} className="activity-item">
                    <div style={{ width: '100%' }}>
                      <div
                        className="skeleton-line"
                        style={{ width: '60%', marginBottom: 8 }}
                      />
                      <div className="skeleton-line" style={{ width: '40%', height: 12 }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="empty-state">
                <p style={{ margin: '0 0 12px' }}>
                  No knowledge records found for this business yet.
                </p>
                <Link to="/submit" className="btn btn-primary">
                  <FilePlus2 size={16} />
                  <span>Submit First Knowledge</span>
                </Link>
              </div>
            ) : (
              <div className="activity-list">
                {recentActivity.map((record) => (
                  <div key={record.id} className="activity-item">
                    <div className="activity-item-main">
                      <p className="activity-item-title">
                        {record.title || 'Untitled Knowledge Record'}
                      </p>
                      <div className="activity-item-meta">
                        {record.category && <span>{record.category}</span>}
                        {record.related_entity && (
                          <span>• {record.related_entity}</span>
                        )}
                        {record.is_revision && (
                          <span className="role-badge">Revision</span>
                        )}
                        <span>
                          • {formatDate(record.updated_at || record.created_at)}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`status-badge ${
                        record.verification_status === 'approved'
                          ? 'status-approved'
                          : 'status-pending'
                      }`}
                    >
                      {record.verification_status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="section-header">
              <h3 className="section-title">Quick Shortcuts</h3>
            </div>

            <div className="shortcuts-grid">
              <Link to="/submit" className="shortcut-card">
                <div className="shortcut-left">
                  <span className="stat-icon stat-icon-indigo">
                    <FilePlus2 size={18} />
                  </span>
                  <div>
                    <div className="shortcut-title">Submit Knowledge</div>
                    <div className="shortcut-desc">
                      Capture notes and extract structured decisions
                    </div>
                  </div>
                </div>
                <ArrowRight size={16} color="var(--text-muted)" />
              </Link>

              <Link to="/knowledge" className="shortcut-card">
                <div className="shortcut-left">
                  <span className="stat-icon stat-icon-emerald">
                    <BookOpen size={18} />
                  </span>
                  <div>
                    <div className="shortcut-title">Knowledge Base</div>
                    <div className="shortcut-desc">
                      Browse approved records and version history
                    </div>
                  </div>
                </div>
                <ArrowRight size={16} color="var(--text-muted)" />
              </Link>

              {isOwner && (
                <Link to="/approvals" className="shortcut-card">
                  <div className="shortcut-left">
                    <span className="stat-icon stat-icon-amber">
                      <Clock size={18} />
                    </span>
                    <div>
                      <div className="shortcut-title">Approval Queue</div>
                      <div className="shortcut-desc">
                        Review pending records and proposed revisions
                      </div>
                    </div>
                  </div>
                  <ArrowRight size={16} color="var(--text-muted)" />
                </Link>
              )}

              <Link to="/chatbot" className="shortcut-card">
                <div className="shortcut-left">
                  <span className="stat-icon stat-icon-indigo">
                    <MessageSquare size={18} />
                  </span>
                  <div>
                    <div className="shortcut-title">AI Chatbot</div>
                    <div className="shortcut-desc">
                      Ask questions grounded in approved knowledge
                    </div>
                  </div>
                </div>
                <ArrowRight size={16} color="var(--text-muted)" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
