export interface ChatAskRequest {
  question: string;
}

export interface ChatAskResponse {
  message: string;
  business_id: string;
  question: string;
  answer: string;
  used_record_ids: string[];
}
