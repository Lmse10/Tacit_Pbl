export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatSourceItem {
  record_id: string;
  title?: string | null;
  category?: string | null;
  source_id?: string | null;
  supporting_excerpt?: string | null;
}

export interface ChatAskRequest {
  question: string;
  history?: ChatHistoryMessage[];
  original_question?: string;
}

export interface RetrievedRecordMeta {
  record_id: string;
  title?: string | null;
  category?: string | null;
  matched_fields?: string[];
  relevance_score?: number;
  source_id?: string | null;
  supporting_source_text?: string | null;
}

export interface ChatAskResponse {
  message: string;
  response_type: 'answer' | 'clarification_required';
  business_id: string;
  role?: string;
  question: string;
  original_question?: string | null;
  answer: string;
  clarification_required: boolean;
  clarification_question?: string | null;
  used_record_ids: string[];
  source_ids: string[];
  sources: ChatSourceItem[];
  confidence: 'high' | 'medium' | 'low';
  clarification_needed: boolean;
  retrieved_records?: RetrievedRecordMeta[];
}
