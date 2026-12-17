import { apiClient } from '../lib/apiClient';
import type { ChatAskRequest, ChatAskResponse } from '../types';

export const chatApi = {
  /** POST /chat/ask */
  ask: (payload: ChatAskRequest) =>
    apiClient.post<ChatAskResponse>('/chat/ask', payload),
};
