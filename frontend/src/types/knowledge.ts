export type VerificationStatus = 'pending' | 'approved' | 'rejected';
export type EntityType = 'customer' | 'supplier' | 'product';
export type EntityVerificationStatus = 'pending' | 'verified' | 'rejected';

export interface KnowledgeSubmissionRequest {
  source_type?: string;
  raw_text: string;
  allow_duplicate?: boolean;
}

export interface KnowledgeRecord {
  id: string;
  business_id: string;
  source_id: string | null;
  category: string | null;
  knowledge_type: string | null;
  title: string | null;
  decision: string | null;
  reason: string | null;
  condition_text: string | null;
  exception_text: string | null;
  previous_experience: string | null;
  risk: string | null;
  advice: string | null;
  related_entity: string | null;
  verification_status: VerificationStatus;
  approved_by: string | null;
  approved_at: string | null;
  parent_record_id: string | null;
  is_revision: boolean;
  revision_reason: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface DuplicateKnowledge {
  id: string;
  title: string;
  preview: string;
  submitted_at: string | null;
  status: 'pending' | 'approved';
  match_type: 'exact' | 'normalized';
}

export interface KnowledgeSubmissionResponse {
  message: string;
  source_id: string;
  extraction_count: number;
  saved_count: number;
  records: KnowledgeRecord[];
}

export interface EntityInput {
  entity_type: EntityType;
  name: string;
  relationship_type?: string;
  description?: string | null;
  details?: Record<string, unknown>;
}

export interface KnowledgeRecordCreateRequest {
  source_id: string;
  category?: string | null;
  knowledge_type?: string | null;
  title?: string | null;
  decision?: string | null;
  reason?: string | null;
  condition_text?: string | null;
  exception_text?: string | null;
  previous_experience?: string | null;
  risk?: string | null;
  advice?: string | null;
  related_entity?: string | null;
  entities?: EntityInput[];
}

export interface LinkedEntitySummary {
  entity_id: string;
  name: string;
  entity_type: EntityType;
  relationship_type: string;
}

export interface KnowledgeRecordCreateResponse {
  message: string;
  record: KnowledgeRecord;
  linked_entities: LinkedEntitySummary[];
}

export interface ApprovedKnowledgeResponse {
  message: string;
  records: KnowledgeRecord[];
}

export interface KnowledgeRecordUpdateRequest {
  category?: string | null;
  knowledge_type?: string | null;
  title?: string | null;
  decision?: string | null;
  reason?: string | null;
  condition_text?: string | null;
  exception_text?: string | null;
  previous_experience?: string | null;
  risk?: string | null;
  advice?: string | null;
  related_entity?: string | null;
  change_reason: string;
}

export interface KnowledgeRevisionResponse {
  message: string;
  original_record_id: string;
  revision: KnowledgeRecord;
}

export interface BusinessEntity {
  id: string;
  business_id: string;
  entity_type: EntityType;
  name: string;
  normalized_name: string;
  description: string | null;
  details: Record<string, unknown>;
  verification_status: EntityVerificationStatus;
  created_from_source_id: string | null;
  created_at: string;
}

export interface BusinessEntitiesResponse {
  message: string;
  entities: BusinessEntity[];
}

export interface EntityVerificationRequest {
  status: 'verified' | 'rejected';
}

export interface EntityVerificationResponse {
  message: string;
  entity: BusinessEntity[];
}
