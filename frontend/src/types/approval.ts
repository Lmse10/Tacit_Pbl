import type { KnowledgeRecord } from './knowledge';

export interface ApprovalDecisionRequest {
  status: 'approved' | 'rejected';
}

export interface ApprovalDecisionResponse {
  message: string;
  record?: KnowledgeRecord;
  original_record?: KnowledgeRecord;
  revision?: KnowledgeRecord;
}

export interface PendingKnowledgeResponse {
  message: string;
  records: KnowledgeRecord[];
}

export interface KnowledgeVersion {
  id: string;
  knowledge_record_id: string;
  version_number: number;
  record_snapshot: KnowledgeRecord;
  changed_by: string;
  change_reason: string;
  created_at: string;
}

export interface KnowledgeHistoryResponse {
  message: string;
  history: KnowledgeVersion[];
}
