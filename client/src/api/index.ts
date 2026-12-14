import api from './client';

export interface LoginData {
  email: string;
  password: string;
}

export interface RegisterData {
  name: string;
  email: string;
  password: string;
}

export const authApi = {
  login: (data: LoginData) => api.post('/auth/login', data),
  register: (data: RegisterData) => api.post('/auth/register', data),
  me: () => api.get('/auth/me'),
  updateProfile: (data: Partial<{ name: string; avatar: string; color: string }>) =>
    api.patch('/auth/profile', data),
};

export const documentsApi = {
  list: (params?: Record<string, string | number>) => api.get('/documents', { params }),
  get: (id: string) => api.get(`/documents/${id}`),
  create: (data: { title?: string; type?: 'doc' | 'board'; workspaceId?: string }) =>
    api.post('/documents', data),
  update: (id: string, data: Record<string, unknown>) => api.patch(`/documents/${id}`, data),
  delete: (id: string) => api.delete(`/documents/${id}`),
  toggleStar: (id: string) => api.post(`/documents/${id}/star`),
  share: (id: string) => api.post(`/documents/${id}/share`),
  invite: (id: string, data: { email: string; role: 'viewer' | 'editor' }) =>
    api.post(`/documents/${id}/invite`, data),
  updatePermissions: (id: string, permissions: unknown[]) =>
    api.patch(`/documents/${id}/permissions`, { permissions }),
  getSnapshots: (id: string) => api.get(`/documents/${id}/snapshots`),
  createSnapshot: (id: string, data: { label?: string; state: string }) =>
    api.post(`/documents/${id}/snapshots`, data),
  restore: (id: string, snapshotId: string) =>
    api.post(`/documents/${id}/restore`, { snapshotId }),
};

export const workspacesApi = {
  list: () => api.get('/workspaces'),
  get: (id: string) => api.get(`/workspaces/${id}`),
  create: (data: { name: string; description?: string }) => api.post('/workspaces', data),
  update: (id: string, data: Record<string, unknown>) => api.patch(`/workspaces/${id}`, data),
  delete: (id: string) => api.delete(`/workspaces/${id}`),
};

export const commentsApi = {
  list: (documentId: string, resolved?: boolean) =>
    api.get('/comments', { params: { documentId, resolved } }),
  create: (data: Record<string, unknown>) => api.post('/comments', data),
  resolve: (id: string) => api.patch(`/comments/${id}/resolve`),
  delete: (id: string) => api.delete(`/comments/${id}`),
};

export const healthApi = {
  check: () => api.get('/health'),
};
