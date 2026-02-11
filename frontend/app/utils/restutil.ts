const API_BASE_URL = 'http://localhost:9000';

const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  return {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json'
  };
};

export const api = {
  register: (email: string, password: string) =>
    fetch(`${API_BASE_URL}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    }),

  login: (email: string, password: string) =>
    fetch(`${API_BASE_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    }),

  getAdminUsers: () =>
    fetch(`${API_BASE_URL}/admin/users`, { headers: getAuthHeaders() }),

  getSpaces: () =>
    fetch(`${API_BASE_URL}/spaces`, { headers: getAuthHeaders() }),

  createSpace: (name: string) =>
    fetch(`${API_BASE_URL}/spaces`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name })
    }),

  updateSpace: (spaceId: string, name: string) =>
    fetch(`${API_BASE_URL}/spaces/${spaceId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name })
    }),

  deleteSpace: (spaceId: string) =>
    fetch(`${API_BASE_URL}/spaces/${spaceId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    }),

  getFiles: (spaceId?: string | null) => {
    const url = spaceId
      ? `${API_BASE_URL}/spaces/${spaceId}/files`
      : `${API_BASE_URL}/files`;
    return fetch(url, { headers: getAuthHeaders() });
  },

  getFileData: (filename: string, spaceId?: string | null) => {
    const url = spaceId
      ? `${API_BASE_URL}/spaces/${spaceId}/files/${encodeURIComponent(filename)}`
      : `${API_BASE_URL}/files/${encodeURIComponent(filename)}`;
    return fetch(url, { headers: getAuthHeaders() });
  },

  uploadFile: (file: File, spaceId?: string | null) => {
    const formData = new FormData();
    formData.append('file', file);
    const url = spaceId
      ? `${API_BASE_URL}/spaces/${spaceId}/upload-excel`
      : `${API_BASE_URL}/upload-excel`;
    return fetch(url, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` },
      body: formData
    });
  },

  deleteFile: (filename: string, spaceId?: string | null) => {
    const url = spaceId
      ? `${API_BASE_URL}/spaces/${spaceId}/files/${encodeURIComponent(filename)}`
      : `${API_BASE_URL}/files/${encodeURIComponent(filename)}`;
    return fetch(url, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
  },

  deleteRow: (filename: string, rowIndex: number, spaceId?: string | null) => {
    const url = spaceId
      ? `${API_BASE_URL}/spaces/${spaceId}/files/${encodeURIComponent(filename)}/rows/${rowIndex}`
      : `${API_BASE_URL}/files/${encodeURIComponent(filename)}/rows/${rowIndex}`;
    return fetch(url, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
  },

  updateRow: (filename: string, rowIndex: number, data: Record<string, any>, spaceId?: string | null) => {
    const url = spaceId
      ? `${API_BASE_URL}/spaces/${spaceId}/files/${encodeURIComponent(filename)}/rows/${rowIndex}`
      : `${API_BASE_URL}/files/${encodeURIComponent(filename)}/rows/${rowIndex}`;
    return fetch(url, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ data })
    });
  },

  addRow: (filename: string, data: Record<string, any>, spaceId?: string | null) => {
    const url = spaceId
      ? `${API_BASE_URL}/spaces/${spaceId}/files/${encodeURIComponent(filename)}/rows`
      : `${API_BASE_URL}/files/${encodeURIComponent(filename)}/rows`;
    return fetch(url, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ data })
    });
  },

  getSubUsers: () =>
    fetch(`${API_BASE_URL}/sub-users`, { headers: getAuthHeaders() }),

  createSubUser: (email: string, password: string, space_id: string, permission: string) =>
    fetch(`${API_BASE_URL}/sub-users`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ email, password, space_id, permission })
    }),

  updateSubUserPermission: (subUserId: string, space_id: string, permission: string) =>
    fetch(`${API_BASE_URL}/sub-users/${subUserId}/permissions`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ space_id, permission })
    }),

  updateColumnNavigable: (spaceId: string, filename: string, columnName: string, navigable: boolean) =>
    fetch(`${API_BASE_URL}/spaces/${spaceId}/files/${encodeURIComponent(filename)}/columns/${encodeURIComponent(columnName)}/navigable`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ navigable })
    }),

  updateColumnType: (spaceId: string, filename: string, columnName: string, dtype: string) =>
    fetch(`${API_BASE_URL}/spaces/${spaceId}/files/${encodeURIComponent(filename)}/columns/${encodeURIComponent(columnName)}/type`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ dtype })
    })
};
