import { apiClient } from '../lib/apiClient';
import type { BusinessProfileResponse } from '../types';

export const businessApi = {
  /** GET /business/profile */
  getProfile: () => apiClient.get<BusinessProfileResponse>('/business/profile'),
};
