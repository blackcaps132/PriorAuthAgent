import axios from 'axios';

const apiClient = axios.create({
  baseURL: 'http://localhost:8001/api/v1',
  timeout: 180000, // 3-minute timeout to allow multi-agent LLM analysis to complete
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }
  return config;
});

/**
 * Extracts a human-readable message from an API error.
 * The backend uses two shapes: AppException returns `{ message }` at the top
 * level, while HTTPException returns `{ detail: { error: { message } } }`.
 */
export function getApiErrorMessage(err: any, fallback = 'Something went wrong'): string {
  const data = err?.response?.data;
  if (err?.message === 'Network Error') {
    return 'Network Error: Cannot reach the backend server or the connection was interrupted. Please ensure the backend server is running.';
  }
  return (
    data?.message ||
    data?.detail?.error?.message ||
    data?.error?.message ||
    (typeof data?.detail === 'string' ? data.detail : undefined) ||
    err?.message ||
    fallback
  );
}

export default apiClient;
