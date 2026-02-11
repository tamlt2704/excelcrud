'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import Navbar from '@/components/Navbar';
import SpaceFilesManager from '@/components/SpaceFilesManager';
import { api } from '../utils/restutil';

interface User {
  _id: string;
  email: string;
  is_admin: boolean;
}

interface FileMetadata {
  filename: string;
  metadata: {
    columns: { name: string; dtype: string; related_files?: string[]; navigable?: boolean }[];
    uploaded_at: string;
    rows: number;
  };
}

interface FileData {
  filename: string;
  metadata: {
    columns: { name: string; dtype: string }[];
    uploaded_at: string;
    rows: number;
  };
  data: Record<string, any>[];
}

interface Space {
  _id: string;
  name: string;
  created_at: string;
  file_count: number;
  total_records: number;
  permission?: string;
}

interface SubUser {
  _id: string;
  email: string;
  permissions: Record<string, string>;
}

export default function Dashboard() {
  const [email, setEmail] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSubUser, setIsSubUser] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [subUsers, setSubUsers] = useState<SubUser[]>([]);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [selectedSpace, setSelectedSpace] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'view' | 'edit'>('view');
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSubUserEmail, setNewSubUserEmail] = useState('');
  const [newSubUserPassword, setNewSubUserPassword] = useState('');
  const [newSubUserSpace, setNewSubUserSpace] = useState('');
  const [newSubUserPermission, setNewSubUserPermission] = useState<'view' | 'edit'>('view');
  const [subUserMessage, setSubUserMessage] = useState('');
  const [files, setFiles] = useState<FileMetadata[]>([]);
  const [selectedFile, setSelectedFile] = useState<FileData | null>(null);
  const [editingRow, setEditingRow] = useState<number | null>(null);
  const [editData, setEditData] = useState<Record<string, any>>({});
  const [newRow, setNewRow] = useState<Record<string, any>>({});
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState('');
  const [uploadProgress, setUploadProgress] = useState<{filename: string; status: string}[]>([]);
  const [activeTab, setActiveTab] = useState<'spaces' | 'subusers'>('spaces');
  const [permissionChanges, setPermissionChanges] = useState<Record<string, Record<string, 'view' | 'edit' | null>>>({});
  const [selectedSpaceForManage, setSelectedSpaceForManage] = useState<string | null>(null);
  const [spaceFiles, setSpaceFiles] = useState<FileMetadata[]>([]);
  const [selectedFileMetadata, setSelectedFileMetadata] = useState<FileMetadata | null>(null);
  const [editingSpaceId, setEditingSpaceId] = useState<string | null>(null);
  const [editingSpaceName, setEditingSpaceName] = useState('');
  const [uploadingSpaceId, setUploadingSpaceId] = useState<string | null>(null);
  const [navigableChanges, setNavigableChanges] = useState<Record<string, boolean>>({});
  const [navigableSaveMessage, setNavigableSaveMessage] = useState('');
  const [typeChanges, setTypeChanges] = useState<Record<string, string>>({});
  const router = useRouter();

  const handleToggleNavigable = (columnName: string, currentValue: boolean) => {
    setNavigableChanges(prev => ({
      ...prev,
      [columnName]: !currentValue
    }));
  };

  const handleTypeChange = (columnName: string, newType: string) => {
    setTypeChanges(prev => ({
      ...prev,
      [columnName]: newType
    }));
  };

  const handleSaveNavigable = async () => {
    if (!selectedFileMetadata || !selectedSpaceForManage) return;
    try {
      for (const [columnName, navigable] of Object.entries(navigableChanges)) {
        await api.updateColumnNavigable(selectedSpaceForManage, selectedFileMetadata.filename, columnName, navigable);
      }
      for (const [columnName, dtype] of Object.entries(typeChanges)) {
        await api.updateColumnType(selectedSpaceForManage, selectedFileMetadata.filename, columnName, dtype);
      }
      setNavigableChanges({});
      setTypeChanges({});
      setNavigableSaveMessage('Changes saved successfully');
      setTimeout(() => setNavigableSaveMessage(''), 3000);
      
      // Reload space files to get updated metadata
      await loadSpaceFiles(selectedSpaceForManage);
      
      // Update selected file metadata with fresh data
      const res = await api.getFiles(selectedSpaceForManage);
      const data = await res.json();
      const updatedFile = data.files.find((f: any) => f.filename === selectedFileMetadata.filename);
      if (updatedFile) {
        setSelectedFileMetadata(updatedFile);
      }
    } catch (err) {
      setNavigableSaveMessage('Failed to save changes');
      setTimeout(() => setNavigableSaveMessage(''), 3000);
      console.error(err);
    }
  };

  const handlePermissionChange = (subUserId: string, spaceId: string, hasEdit: boolean) => {
    setPermissionChanges(prev => ({
      ...prev,
      [subUserId]: {
        ...prev[subUserId],
        [spaceId]: hasEdit ? 'edit' : 'view'
      }
    }));
  };

  const handleSavePermissions = async () => {
    try {
      for (const [subUserId, permissions] of Object.entries(permissionChanges)) {
        for (const [spaceId, permission] of Object.entries(permissions)) {
          if (permission) {
            await api.updateSubUserPermission(subUserId, spaceId, permission);
          }
        }
      }
      setPermissionChanges({});
      setSubUserMessage('Permissions updated successfully');
      loadSubUsers();
    } catch (err) {
      setSubUserMessage('Failed to update permissions');
      console.error(err);
    }
  };

  const loadSpaceFiles = async (spaceId: string | null) => {
    try {
      const res = await api.getFiles(spaceId);
      const data = await res.json();
      setSpaceFiles(data.files);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteFile = async (filename: string) => {
    if (!confirm(`Delete ${filename}?`)) return;
    try {
      await api.deleteFile(filename, selectedSpaceForManage);
      if (selectedFileMetadata?.filename === filename) {
        setSelectedFileMetadata(null);
      }
      loadSpaceFiles(selectedSpaceForManage);
      loadSpaces();
    } catch (err) {
      console.error(err);
    }
  };

  const handleUploadToSpace = async () => {
    if (!file) return;
    setUploading(true);
    setUploadMessage('');
    try {
      const res = await api.uploadFile(file, selectedSpaceForManage);
      const data = await res.json();
      if (res.ok) {
        setUploadMessage(`Success: ${data.message}`);
        setFile(null);
        loadSpaceFiles(selectedSpaceForManage);
        loadSpaces();
      } else {
        setUploadMessage(`Error: ${data.detail}`);
      }
    } catch (err) {
      setUploadMessage('Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const loadSubUsers = () => {
    api.getSubUsers()
      .then(res => res.json())
      .then(data => setSubUsers(data.sub_users))
      .catch(err => console.error(err));
  };

  const handleCreateSubUser = async () => {
    if (!newSubUserEmail || !newSubUserPassword || !newSubUserSpace) {
      setSubUserMessage('Please fill all fields');
      return;
    }
    try {
      const res = await api.createSubUser(newSubUserEmail, newSubUserPassword, newSubUserSpace, newSubUserPermission);
      const data = await res.json();
      if (res.ok) {
        setNewSubUserEmail('');
        setNewSubUserPassword('');
        setNewSubUserSpace('');
        setNewSubUserPermission('view');
        setSubUserMessage('Sub-user created successfully');
        loadSubUsers();
      } else {
        setSubUserMessage(`Error: ${data.detail}`);
      }
    } catch (err) {
      setSubUserMessage('Failed to create sub-user');
      console.error(err);
    }
  };

  const loadSpaces = () => {
    const token = localStorage.getItem('token');
    fetch('http://localhost:9000/spaces', {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => setSpaces(data.spaces))
      .catch(err => console.error(err));
  };

  const handleCreateSpace = async () => {
    if (!newSpaceName) return;
    const token = localStorage.getItem('token');
    try {
      const res = await fetch('http://localhost:9000/spaces', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newSpaceName })
      });
      const data = await res.json();
      if (res.ok) {
        setNewSpaceName('');
        loadSpaces();
      } else {
        alert(data.detail);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateSpace = async (spaceId: string) => {
    if (!editingSpaceName) return;
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`http://localhost:9000/spaces/${spaceId}`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editingSpaceName })
      });
      const data = await res.json();
      if (res.ok) {
        setEditingSpaceId(null);
        setEditingSpaceName('');
        loadSpaces();
      } else {
        alert(data.detail);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteSpace = async (spaceId: string) => {
    const space = spaces.find(s => s._id === spaceId);
    if (!space) return;
    
    const hasData = space.file_count > 0 || space.total_records > 0;
    const message = hasData 
      ? `WARNING: This space contains ${space.file_count} file(s) with ${space.total_records} total record(s).\n\nDeleting this space will permanently delete:\n- All files\n- All data\n- All lookup tables\n\nThis action cannot be undone. Continue?`
      : 'Delete this empty space?';
    
    if (!confirm(message)) return;
    
    const token = localStorage.getItem('token');
    try {
      await fetch(`http://localhost:9000/spaces/${spaceId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (selectedSpaceForManage === spaceId) {
        setSelectedSpaceForManage(null);
        setSelectedFileMetadata(null);
      }
      loadSpaces();
    } catch (err) {
      console.error(err);
    }
  };

  const handleUploadToSpaceFromTable = async (spaceId: string, files: FileList | File) => {
    setUploadingSpaceId(spaceId);
    const fileArray = files instanceof FileList ? Array.from(files) : [files];
    setUploadProgress(fileArray.map(f => ({ filename: f.name, status: 'pending' })));
    
    const token = localStorage.getItem('token');
    
    for (let i = 0; i < fileArray.length; i++) {
      const file = fileArray[i];
      setUploadProgress(prev => prev.map((p, idx) => 
        idx === i ? { ...p, status: 'uploading' } : p
      ));
      
      const formData = new FormData();
      formData.append('file', file);
      
      try {
        const res = await fetch(`http://localhost:9000/spaces/${spaceId}/upload-excel`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData,
        });
        
        setUploadProgress(prev => prev.map((p, idx) => 
          idx === i ? { ...p, status: res.ok ? 'success' : 'failed' } : p
        ));
      } catch (err) {
        setUploadProgress(prev => prev.map((p, idx) => 
          idx === i ? { ...p, status: 'failed' } : p
        ));
      }
    }
    
    loadSpaces();
    if (selectedSpaceForManage === spaceId) {
      loadSpaceFiles(spaceId);
    }
    
    setTimeout(() => {
      setUploadingSpaceId(null);
      setUploadProgress([]);
    }, 3000);
  };

  const handleExportToExcel = () => {
    if (!selectedFile) return;
    
    const ws = XLSX.utils.json_to_sheet(selectedFile.data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Data');
    XLSX.writeFile(wb, selectedFile.filename.replace(/\.[^/.]+$/, '') + '_export.xlsx');
  };

  const handleDeleteRow = async (rowIndex: number) => {
    if (!selectedFile) return;
    const token = localStorage.getItem('token');
    const url = selectedSpace 
      ? `http://localhost:9000/spaces/${selectedSpace}/files/${encodeURIComponent(selectedFile.filename)}/rows/${rowIndex}`
      : `http://localhost:9000/files/${encodeURIComponent(selectedFile.filename)}/rows/${rowIndex}`;
    try {
      await fetch(url, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      loadFileData(selectedFile.filename);
    } catch (err) {
      console.error(err);
    }
  };

  const handleEditRow = (rowIndex: number, row: Record<string, any>) => {
    setEditingRow(rowIndex);
    setEditData({ ...row });
  };

  const handleSaveRow = async (rowIndex: number) => {
    if (!selectedFile) return;
    const token = localStorage.getItem('token');
    const url = selectedSpace
      ? `http://localhost:9000/spaces/${selectedSpace}/files/${encodeURIComponent(selectedFile.filename)}/rows/${rowIndex}`
      : `http://localhost:9000/files/${encodeURIComponent(selectedFile.filename)}/rows/${rowIndex}`;
    try {
      await fetch(url, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: editData })
      });
      setEditingRow(null);
      loadFileData(selectedFile.filename);
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddRow = async () => {
    if (!selectedFile) return;
    const token = localStorage.getItem('token');
    const url = selectedSpace
      ? `http://localhost:9000/spaces/${selectedSpace}/files/${encodeURIComponent(selectedFile.filename)}/rows`
      : `http://localhost:9000/files/${encodeURIComponent(selectedFile.filename)}/rows`;
    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: newRow })
      });
      setNewRow({});
      loadFileData(selectedFile.filename);
    } catch (err) {
      console.error(err);
    }
  };

  const loadFileData = async (filename: string) => {
    const token = localStorage.getItem('token');
    const url = selectedSpace
      ? `http://localhost:9000/spaces/${selectedSpace}/files/${encodeURIComponent(filename)}`
      : `http://localhost:9000/files/${encodeURIComponent(filename)}`;
    try {
      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      setSelectedFile(data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadFiles = () => {
    const token = localStorage.getItem('token');
    const url = selectedSpace
      ? `http://localhost:9000/spaces/${selectedSpace}/files`
      : 'http://localhost:9000/files';
    fetch(url, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => setFiles(data.files))
      .catch(err => console.error(err));
  };

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userEmail = localStorage.getItem('email');
    const adminStatus = localStorage.getItem('is_admin') === 'true';
    const savedSpace = localStorage.getItem('selectedSpaceForManage');
    const savedFile = localStorage.getItem('selectedFileMetadata');
    
    if (!token) {
      router.push('/login');
      return;
    }
    
    setEmail(userEmail || '');
    setIsAdmin(adminStatus);
    if (savedSpace) setSelectedSpaceForManage(savedSpace);
    if (savedFile) setSelectedFileMetadata(JSON.parse(savedFile));

    loadSpaces();
    loadFiles();
    
    const subUserStatus = localStorage.getItem('is_sub_user') === 'true';
    setIsSubUser(subUserStatus);
    
    if (!subUserStatus) {
      loadSubUsers();
    }

    if (adminStatus) {
      fetch('http://localhost:9000/admin/users', {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => setUsers(data.users))
        .catch(err => console.error(err));
    }
  }, [router]);

  useEffect(() => {
    if (selectedSpace !== null) {
      loadFiles();
    }
  }, [selectedSpace]);

  useEffect(() => {
    if (selectedSpaceForManage) {
      localStorage.setItem('selectedSpaceForManage', selectedSpaceForManage);
      loadSpaceFiles(selectedSpaceForManage);
    } else {
      localStorage.removeItem('selectedSpaceForManage');
    }
  }, [selectedSpaceForManage]);

  useEffect(() => {
    if (selectedFileMetadata) {
      localStorage.setItem('selectedFileMetadata', JSON.stringify(selectedFileMetadata));
    } else {
      localStorage.removeItem('selectedFileMetadata');
    }
  }, [selectedFileMetadata]);

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('email');
    localStorage.removeItem('is_admin');
    localStorage.removeItem('is_sub_user');
    localStorage.removeItem('selectedSpaceForManage');
    localStorage.removeItem('selectedFileMetadata');
    router.push('/login');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setUploadMessage('');
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    
    setUploading(true);
    setUploadMessage('');
    
    const formData = new FormData();
    formData.append('file', file);
    
    const token = localStorage.getItem('token');
    const url = selectedSpace
      ? `http://localhost:9000/spaces/${selectedSpace}/upload-excel`
      : 'http://localhost:9000/upload-excel';
    
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData,
      });
      
      const data = await res.json();
      
      if (res.ok) {
        setUploadMessage(`Success: ${data.message} (${data.rows} rows)`);
        setFile(null);
        loadFiles();
        loadSpaces();
      } else {
        setUploadMessage(`Error: ${data.detail}`);
      }
    } catch (err) {
      setUploadMessage('Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar email={email} isSubUser={isSubUser} onLogout={handleLogout} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!isSubUser && (
          <div className="bg-white rounded-lg shadow mb-6">
            <div className="border-b">
              <nav className="flex">
                <button
                  onClick={() => setActiveTab('spaces')}
                  className={`px-6 py-4 font-medium border-b-2 transition-colors ${
                    activeTab === 'spaces'
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
                >
                  Spaces
                </button>
                <button
                  onClick={() => setActiveTab('subusers')}
                  className={`px-6 py-4 font-medium border-b-2 transition-colors ${
                    activeTab === 'subusers'
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
                >
                  Sub Users
                </button>
              </nav>
            </div>
            {activeTab === 'subusers' && (
              <div className="p-6">
                <h2 className="text-2xl font-bold mb-4">Sub Users</h2>
            <div className="space-y-4 mb-4">
              <div className="grid grid-cols-5 gap-2">
                <input
                  type="email"
                  placeholder="Email"
                  value={newSubUserEmail}
                  onChange={(e) => setNewSubUserEmail(e.target.value)}
                  className="border rounded px-4 py-2"
                />
                <input
                  type="password"
                  placeholder="Password"
                  value={newSubUserPassword}
                  onChange={(e) => setNewSubUserPassword(e.target.value)}
                  className="border rounded px-4 py-2"
                />
                <select
                  value={newSubUserSpace}
                  onChange={(e) => setNewSubUserSpace(e.target.value)}
                  className="border rounded px-4 py-2"
                >
                  <option value="">Select Space</option>
                  {spaces.map((space) => (
                    <option key={space._id} value={space._id}>{space.name}</option>
                  ))}
                </select>
                <select
                  value={newSubUserPermission}
                  onChange={(e) => setNewSubUserPermission(e.target.value as 'view' | 'edit')}
                  className="border rounded px-4 py-2"
                >
                  <option value="view">View</option>
                  <option value="edit">Edit</option>
                </select>
                <button
                  onClick={handleCreateSubUser}
                  className="bg-purple-500 text-white px-4 py-2 rounded hover:bg-purple-600"
                >
                  Create Sub User
                </button>
              </div>
              {subUserMessage && <p className="text-sm mt-2">{subUserMessage}</p>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border px-4 py-2 text-left">Email</th>
                    {spaces.map((space) => (
                      <th key={space._id} className="border px-4 py-2 text-center">{space.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {subUsers.map((user) => (
                    <tr key={user._id}>
                      <td className="border px-4 py-2">{user.email}</td>
                      {spaces.map((space) => {
                        const currentPerm = user.permissions[space._id];
                        const changedPerm = permissionChanges[user._id]?.[space._id];
                        const isEdit = changedPerm !== undefined ? changedPerm === 'edit' : currentPerm === 'edit';
                        return (
                          <td key={space._id} className="border px-4 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={isEdit}
                              onChange={(e) => handlePermissionChange(user._id, space._id, e.target.checked)}
                              className="w-4 h-4 cursor-pointer"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {Object.keys(permissionChanges).length > 0 && (
              <button
                onClick={handleSavePermissions}
                className="mt-4 bg-blue-500 text-white px-6 py-2 rounded hover:bg-blue-600"
              >
                Save Changes
              </button>
            )}
              </div>
            )}
            {activeTab === 'spaces' && (
              <div className="p-6">
                <h2 className="text-2xl font-bold mb-4">Spaces</h2>
            <div className="space-y-4 mb-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="New space name"
                  value={newSpaceName}
                  onChange={(e) => setNewSpaceName(e.target.value)}
                  className="flex-1 border rounded px-4 py-2"
                />
                <button
                  onClick={handleCreateSpace}
                  className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600"
                >
                  Create Space
                </button>
              </div>
            </div>
            <div className="overflow-x-auto rounded-lg shadow">
            <table className="w-full border-collapse mb-6">
              <thead>
                <tr className="bg-gradient-to-r from-blue-500 to-blue-600 text-white">
                  <th className="px-6 py-3 text-left text-sm font-semibold">Space Name</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold">Files</th>
                  <th className="px-6 py-3 text-left text-sm font-semibold">Total Records</th>
                  <th className="px-6 py-3 text-center text-sm font-semibold w-24">Upload</th>
                  <th className="px-6 py-3 text-center text-sm font-semibold w-24">Edit</th>
                  <th className="px-6 py-3 text-center text-sm font-semibold w-24">Delete</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {spaces && spaces.map((space) => (
                  <tr key={space._id} className={`transition-all duration-150 cursor-pointer ${selectedSpaceForManage === space._id ? 'bg-blue-50 border-l-4 border-blue-500 shadow-sm' : 'hover:bg-gray-50'}`}
                      onClick={() => { 
                        setSelectedSpaceForManage(space._id); 
                        setSelectedFileMetadata(null);
                        setNavigableChanges({});
                        setTypeChanges({});
                        setNavigableSaveMessage('');
                        loadSpaceFiles(space._id); 
                      }}>
                    <td className="px-6 py-4">
                      {editingSpaceId === space._id ? (
                        <input
                          value={editingSpaceName}
                          onChange={(e) => setEditingSpaceName(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          className="border border-blue-300 rounded px-3 py-1 w-full focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      ) : (
                        <span className="font-medium text-gray-900">{space.name}</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-gray-700">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                        {space.file_count}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-700">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                        {space.total_records}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                      <label className="cursor-pointer text-purple-600 hover:text-purple-800 transition-colors" title="Upload">
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              setUploadingSpaceId(space._id);
                              handleUploadToSpaceFromTable(space._id, e.target.files[0]);
                              e.target.value = '';
                            }
                          }}
                        />
                        <svg className="w-5 h-5 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                        </svg>
                      </label>
                    </td>
                    <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                      {editingSpaceId === space._id ? (
                        <>
                          <button onClick={() => handleUpdateSpace(space._id)} className="text-green-600 hover:text-green-800 transition-colors mr-2" title="Save">
                            <svg className="w-5 h-5 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                          </button>
                          <button onClick={() => { setEditingSpaceId(null); setEditingSpaceName(''); }} className="text-gray-500 hover:text-gray-700 transition-colors" title="Cancel">
                            <svg className="w-5 h-5 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </>
                      ) : (
                        <button onClick={() => { setEditingSpaceId(space._id); setEditingSpaceName(space.name); }} className="text-blue-600 hover:text-blue-800 transition-colors" title="Edit">
                          <svg className="w-5 h-5 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => handleDeleteSpace(space._id)} className="text-red-600 hover:text-red-800 transition-colors" title="Delete">
                        <svg className="w-5 h-5 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {uploadProgress.length > 0 && (
              <div className="mt-4 p-4 bg-blue-50 rounded-lg">
                <h4 className="font-semibold mb-2">Upload Progress:</h4>
                <div className="space-y-1">
                  {uploadProgress.map((file, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-sm">
                      <span className="flex-1">{file.filename}</span>
                      {file.status === 'pending' && <span className="text-gray-500">⏳ Pending</span>}
                      {file.status === 'uploading' && <span className="text-blue-600">⏳ Uploading...</span>}
                      {file.status === 'success' && <span className="text-green-600">✓ Success</span>}
                      {file.status === 'failed' && <span className="text-red-600">✗ Failed</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {selectedSpaceForManage !== undefined && selectedSpaceForManage !== null && (
              <SpaceFilesManager
                spaceName={spaces?.find(s => s._id === selectedSpaceForManage)?.name || ''}
                spaceId={selectedSpaceForManage}
                spaceFiles={spaceFiles}
                selectedFileMetadata={selectedFileMetadata}
                navigableChanges={navigableChanges}
                navigableSaveMessage={navigableSaveMessage}
                typeChanges={typeChanges}
                onSelectFile={setSelectedFileMetadata}
                onDeleteFile={handleDeleteFile}
                onToggleNavigable={handleToggleNavigable}
                onTypeChange={handleTypeChange}
                onSaveNavigable={handleSaveNavigable}
                onCloseMetadata={() => setSelectedFileMetadata(null)}
              />
            )}
              </div>
            )}
          </div>
        )}
        {isSubUser && (
          <div className="bg-white p-6 rounded shadow mb-6">
            <h2 className="text-2xl font-bold mb-4">My Spaces</h2>
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border px-4 py-2 text-left">Space Name</th>
                  <th className="border px-4 py-2 text-left">Files</th>
                  <th className="border px-4 py-2 text-left">Total Records</th>
                  <th className="border px-4 py-2 text-left">Permission</th>
                  <th className="border px-4 py-2 text-left">Action</th>
                </tr>
              </thead>
              <tbody>
                {spaces.map((space) => (
                  <tr key={space._id} className={`hover:bg-gray-50 ${selectedSpace === space._id ? 'bg-blue-50' : ''}`}>
                    <td className="border px-4 py-2">{space.name}</td>
                    <td className="border px-4 py-2">{space.file_count}</td>
                    <td className="border px-4 py-2">{space.total_records}</td>
                    <td className="border px-4 py-2">{space.permission}</td>
                    <td className="border px-4 py-2">
                      <button
                        onClick={() => { setSelectedSpace(space._id); setViewMode('view'); }}
                        className="text-blue-500 hover:text-blue-700 mr-2"
                      >
                        View
                      </button>
                      {space.permission === 'edit' && (
                        <button
                          onClick={() => { setSelectedSpace(space._id); setViewMode('edit'); }}
                          className="text-green-500 hover:text-green-700"
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {isAdmin && (
          <div className="bg-white p-6 rounded shadow">
            <h2 className="text-2xl font-bold mb-4">Users</h2>
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2">Email</th>
                  <th className="text-left py-2">Admin</th>
                </tr>
              </thead>
              <tbody>
                {users.map(user => (
                  <tr key={user._id} className="border-b">
                    <td className="py-2">{user.email}</td>
                    <td className="py-2">{user.is_admin ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
