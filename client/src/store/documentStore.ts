import { create } from 'zustand';
import { documentsApi } from '../api';

export interface Document {
  _id: string;
  title: string;
  type: 'doc' | 'board';
  ownerId: {
    _id: string;
    name: string;
    email: string;
    color: string;
  };
  permissions: Array<{
    userId: { _id: string; name: string; email?: string; color: string };
    role: string;
  }>;
  workspaceId?: string;
  icon?: string;
  isPublic: boolean;
  starredBy?: string[];
  createdAt: string;
  updatedAt: string;
}

interface DocumentState {
  documents: Document[];
  currentDocument: Document | null;
  isLoading: boolean;
  error: string | null;
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };

  fetchDocuments: (params?: Record<string, string | number>) => Promise<void>;
  fetchDocument: (id: string) => Promise<void>;
  createDocument: (data: { title?: string; type?: 'doc' | 'board'; workspaceId?: string }) => Promise<Document>;
  updateDocument: (id: string, data: Record<string, unknown>) => Promise<void>;
  deleteDocument: (id: string) => Promise<void>;
  toggleStar: (id: string, userId: string) => Promise<boolean>;
  setCurrentDocument: (doc: Document | null) => void;
  clearError: () => void;
}

export const useDocumentStore = create<DocumentState>((set, _get) => ({
  documents: [],
  currentDocument: null,
  isLoading: false,
  error: null,
  pagination: { total: 0, page: 1, limit: 20, pages: 0 },

  fetchDocuments: async (params) => {
    set({ isLoading: true, error: null });
    try {
      const res = await documentsApi.list(params);
      set({
        documents: res.data.data,
        pagination: res.data.pagination,
        isLoading: false,
      });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      set({ error: e.response?.data?.message || 'Failed to load documents', isLoading: false });
    }
  },

  fetchDocument: async (id) => {
    set({ isLoading: true, error: null });
    try {
      const res = await documentsApi.get(id);
      set({ currentDocument: res.data.data, isLoading: false });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      set({ error: e.response?.data?.message || 'Failed to load document', isLoading: false });
    }
  },

  createDocument: async (data) => {
    const res = await documentsApi.create(data);
    const newDoc = res.data.data;
    set((state) => ({ documents: [newDoc, ...state.documents] }));
    return newDoc;
  },

  updateDocument: async (id, data) => {
    const res = await documentsApi.update(id, data);
    const updated = res.data.data;
    set((state) => ({
      documents: state.documents.map((d) => (d._id === id ? updated : d)),
      currentDocument: state.currentDocument?._id === id ? updated : state.currentDocument,
    }));
  },

  deleteDocument: async (id) => {
    await documentsApi.delete(id);
    set((state) => ({
      documents: state.documents.filter((d) => d._id !== id),
      currentDocument: state.currentDocument?._id === id ? null : state.currentDocument,
    }));
  },

  toggleStar: async (id, _userId) => {
    const res = await documentsApi.toggleStar(id);
    const { starred, starredBy } = res.data;
    set((state) => ({
      documents: state.documents.map((d) => (d._id === id ? { ...d, starredBy } : d)),
      currentDocument:
        state.currentDocument?._id === id
          ? { ...state.currentDocument, starredBy }
          : state.currentDocument,
    }));
    return starred;
  },

  setCurrentDocument: (doc) => set({ currentDocument: doc }),
  clearError: () => set({ error: null }),
}));
