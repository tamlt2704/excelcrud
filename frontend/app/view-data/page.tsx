'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import * as XLSX from 'xlsx';
import Navbar from '@/components/Navbar';

interface FileData {
  filename: string;
  metadata: {
    columns: { name: string; dtype: string; foreign_key?: boolean; related_files?: string[]; navigable?: boolean }[];
    uploaded_at: string;
    rows: number;
  };
  data: Record<string, any>[];
}

interface RelatedFileInfo {
  filename: string;
  columnName: string;
  value: string;
}

export default function ViewData() {
  const [email, setEmail] = useState('');
  const [isSubUser, setIsSubUser] = useState(false);
  const [fileData, setFileData] = useState<FileData | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editingRow, setEditingRow] = useState<number | null>(null);
  const [editData, setEditData] = useState<Record<string, any>>({});
  const [newRow, setNewRow] = useState<Record<string, any>>({});
  const [showRelatedPopup, setShowRelatedPopup] = useState(false);
  const [relatedFilesInfo, setRelatedFilesInfo] = useState<RelatedFileInfo[]>([]);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [showMetadataPopup, setShowMetadataPopup] = useState(false);
  const [editingMetadata, setEditingMetadata] = useState<{name: string; dtype: string}[]>([]);
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const filename = searchParams.get('filename');
  const spaceId = searchParams.get('spaceId');
  const permission = searchParams.get('permission');
  const highlightColumn = searchParams.get('columnName');
  const highlightValue = searchParams.get('value');

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userEmail = localStorage.getItem('email');
    const subUserStatus = localStorage.getItem('is_sub_user') === 'true';
    
    if (!token) {
      router.push('/login');
      return;
    }
    
    setEmail(userEmail || '');
    setIsSubUser(subUserStatus);
    setEditMode(permission === 'edit');
    
    if (filename) {
      loadFileData();
    }
  }, [filename, spaceId]);

  const loadFileData = async () => {
    const token = localStorage.getItem('token');
    const url = spaceId
      ? `http://localhost:9000/spaces/${spaceId}/files/${encodeURIComponent(filename!)}`
      : `http://localhost:9000/files/${encodeURIComponent(filename!)}`;
    
    try {
      const res = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      setFileData(data);
      
      // Scroll to highlighted row if column and value are provided
      if (highlightColumn && highlightValue) {
        setTimeout(() => {
          const rowIndex = data.data.findIndex((row: any) => String(row[highlightColumn]) === highlightValue);
          if (rowIndex !== -1) {
            const rowElement = document.getElementById(`row-${rowIndex}`);
            if (rowElement) {
              rowElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
              rowElement.classList.add('bg-yellow-100');
              setTimeout(() => rowElement.classList.remove('bg-yellow-100'), 3000);
            }
          }
        }, 100);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('email');
    localStorage.removeItem('is_admin');
    localStorage.removeItem('is_sub_user');
    router.push('/login');
  };

  const handleExportToExcel = () => {
    if (!fileData) return;
    const ws = XLSX.utils.json_to_sheet(fileData.data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Data');
    XLSX.writeFile(wb, fileData.filename.replace(/\.[^/.]+$/, '') + '_export.xlsx');
  };

  const handleEditRow = (rowIndex: number, row: Record<string, any>) => {
    setEditingRow(rowIndex);
    setEditData({ ...row });
  };

  const handleSaveRow = async (rowIndex: number) => {
    if (!fileData) return;
    const token = localStorage.getItem('token');
    const url = spaceId
      ? `http://localhost:9000/spaces/${spaceId}/files/${encodeURIComponent(fileData.filename)}/rows/${rowIndex}`
      : `http://localhost:9000/files/${encodeURIComponent(fileData.filename)}/rows/${rowIndex}`;
    
    try {
      await fetch(url, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: editData })
      });
      setEditingRow(null);
      loadFileData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteRow = async (rowIndex: number) => {
    if (!fileData) return;
    const token = localStorage.getItem('token');
    const url = spaceId
      ? `http://localhost:9000/spaces/${spaceId}/files/${encodeURIComponent(fileData.filename)}/rows/${rowIndex}`
      : `http://localhost:9000/files/${encodeURIComponent(fileData.filename)}/rows/${rowIndex}`;
    
    try {
      await fetch(url, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      loadFileData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddRow = async () => {
    if (!fileData) return;
    const token = localStorage.getItem('token');
    const url = spaceId
      ? `http://localhost:9000/spaces/${spaceId}/files/${encodeURIComponent(fileData.filename)}/rows`
      : `http://localhost:9000/files/${encodeURIComponent(fileData.filename)}/rows`;
    
    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: newRow })
      });
      setNewRow({});
      loadFileData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateMetadata = async () => {
    if (!fileData) return;
    const token = localStorage.getItem('token');
    const url = spaceId
      ? `http://localhost:9000/spaces/${spaceId}/files/${encodeURIComponent(fileData.filename)}/metadata`
      : `http://localhost:9000/files/${encodeURIComponent(fileData.filename)}/metadata`;
    
    try {
      await fetch(url, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ columns: editingMetadata })
      });
      setShowMetadataPopup(false);
      loadFileData();
    } catch (err) {
      console.error(err);
    }
  };

  const filteredData = fileData?.data?.filter((row) => {
    const matchesFilters = Object.entries(columnFilters).every(([col, filterVal]) => 
      filterVal === '' || String(row[col]).toLowerCase().includes(filterVal.toLowerCase())
    );
    return matchesFilters;
  }) || [];

  const sortedData = [...filteredData].sort((a, b) => {
    if (!sortColumn) return 0;
    const aVal = a[sortColumn];
    const bVal = b[sortColumn];
    if (aVal === bVal) return 0;
    const comparison = aVal < bVal ? -1 : 1;
    return sortDirection === 'asc' ? comparison : -comparison;
  });

  const handleSort = (column: string) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  if (!fileData) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navbar email={email} isSubUser={isSubUser} onLogout={handleLogout} />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <p>Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar email={email} isSubUser={isSubUser} onLogout={handleLogout} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white p-6 rounded-lg shadow">
          <div className="flex justify-between items-center mb-6">
            <div>
              <button
                onClick={() => router.push('/dashboard')}
                className="text-blue-500 hover:text-blue-700 mb-2 flex items-center"
              >
                <svg className="w-5 h-5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
                Back to Dashboard
              </button>
              <h1 className="text-3xl font-bold mt-2">{fileData.filename}</h1>
              <p className="text-gray-600 mt-1">{filteredData.length} / {fileData?.data?.length || 0} rows</p>
            </div>
            <div className="flex gap-2">
              {editMode && (
                <button
                  onClick={() => {
                    setEditingMetadata(fileData.metadata.columns.map(c => ({name: c.name, dtype: c.dtype})));
                    setShowMetadataPopup(true);
                  }}
                  className="bg-purple-500 text-white px-6 py-2 rounded-lg hover:bg-purple-600 flex items-center"
                >
                  <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  Metadata
                </button>
              )}
              <button
                onClick={handleExportToExcel}
                className="bg-blue-500 text-white px-6 py-2 rounded-lg hover:bg-blue-600 flex items-center"
              >
                <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Export to Excel
              </button>
            </div>
          </div>
          
          <div className="overflow-x-auto rounded-lg shadow-lg">
            <table className="w-full">
              <thead>
                <tr className="bg-gradient-to-r from-blue-500 to-blue-600 text-white">
                  {fileData?.metadata?.columns?.map((col) => (
                    <th key={col.name} className="px-3 py-2 text-left text-xs font-semibold uppercase cursor-pointer hover:bg-blue-700" onClick={() => handleSort(col.name)}>
                      <div className="flex items-center gap-1">
                        {col.name}
                        {sortColumn === col.name && (
                          <span>{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        )}
                      </div>
                    </th>
                  ))}
                  {editMode && (
                    <th className="px-3 py-2 text-center text-xs font-semibold uppercase">Actions</th>
                  )}
                </tr>
                <tr className="bg-blue-100">
                  {fileData?.metadata?.columns?.map((col) => (
                    <th key={col.name} className="px-3 py-1">
                      <input
                        type="text"
                        placeholder="Filter..."
                        value={columnFilters[col.name] || ''}
                        onChange={(e) => setColumnFilters({...columnFilters, [col.name]: e.target.value})}
                        className="w-full border border-gray-300 rounded px-2 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </th>
                  ))}
                  {editMode && <th className="px-3 py-1"></th>}
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {sortedData.map((row, idx) => (
                  <tr key={idx} id={`row-${idx}`} className="hover:bg-blue-50">
                    {fileData?.metadata?.columns?.map((col) => (
                      <td key={col.name} className="px-3 py-2 text-xs">
                        {editMode && editingRow === idx ? (
                          <input
                            value={editData[col.name] || ''}
                            onChange={(e) => setEditData({ ...editData, [col.name]: e.target.value })}
                            className="w-full border border-blue-300 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        ) : col.navigable && col.related_files && col.related_files.length > 0 ? (
                          <a
                            href="#"
                            onClick={(e) => {
                              e.preventDefault();
                              const info = col.related_files!.map(f => ({
                                filename: f,
                                columnName: col.name,
                                value: String(row[col.name])
                              }));
                              setRelatedFilesInfo(info);
                              setShowRelatedPopup(true);
                            }}
                            className="text-blue-600 hover:text-blue-800 underline font-medium text-xs"
                          >
                            {row[col.name]}
                          </a>
                        ) : (
                          <span className="text-gray-900 text-xs">{row[col.name]}</span>
                        )}
                      </td>
                    ))}
                    {editMode && (
                      <td className="px-3 py-2 text-center">
                        {editingRow === idx ? (
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => handleSaveRow(idx)} className="text-green-600 hover:text-green-800" title="Save">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                              </svg>
                            </button>
                            <button onClick={() => setEditingRow(null)} className="text-gray-500 hover:text-gray-700" title="Cancel">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => handleEditRow(idx, row)} className="text-blue-600 hover:text-blue-800" title="Edit">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                            </button>
                            <button onClick={() => handleDeleteRow(idx)} className="text-red-600 hover:text-red-800" title="Delete">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {editMode && (
                  <tr className="bg-gray-50">
                    {fileData?.metadata?.columns?.map((col) => (
                      <td key={col.name} className="px-3 py-2">
                        <input
                          placeholder={`New ${col.name}`}
                          value={newRow[col.name] || ''}
                          onChange={(e) => setNewRow({ ...newRow, [col.name]: e.target.value })}
                          className="w-full border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                      </td>
                    ))}
                    <td className="px-3 py-2 text-center">
                      <button onClick={handleAddRow} className="bg-green-500 text-white px-3 py-1 rounded text-xs hover:bg-green-600">
                        Add Row
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        {showRelatedPopup && (
          <div className="fixed inset-0 bg-black bg-opacity-30 flex items-center justify-center z-50">
            <div className="bg-white bg-opacity-95 rounded-lg p-4 max-w-xs w-full shadow-lg">
              <h3 className="text-lg font-bold mb-3">Select Related File</h3>
              <div className="space-y-2">
                {relatedFilesInfo.map((info) => (
                  <button
                    key={info.filename}
                    onClick={() => {
                      const params = new URLSearchParams({
                        filename: info.filename,
                        permission: permission || 'view',
                        columnName: info.columnName,
                        value: info.value,
                        ...(spaceId && { spaceId })
                      });
                      router.push(`/view-data?${params.toString()}`);
                      setShowRelatedPopup(false);
                    }}
                    className="w-full text-left px-3 py-2 text-sm border rounded hover:bg-blue-50 hover:border-blue-500"
                  >
                    {info.filename}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setShowRelatedPopup(false)}
                className="mt-3 w-full bg-gray-500 text-white px-3 py-2 text-sm rounded hover:bg-gray-600"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        {showMetadataPopup && (
          <div className="fixed inset-0 bg-black bg-opacity-30 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md w-full shadow-lg">
              <h3 className="text-xl font-bold mb-4">Edit Metadata</h3>
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {editingMetadata.map((col, idx) => (
                  <div key={col.name} className="flex items-center gap-3">
                    <span className="font-medium text-sm w-32">{col.name}:</span>
                    <select
                      value={col.dtype}
                      onChange={(e) => {
                        const updated = [...editingMetadata];
                        updated[idx].dtype = e.target.value;
                        setEditingMetadata(updated);
                      }}
                      className="flex-1 border border-gray-300 rounded px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      <option value="str">str</option>
                      <option value="enum">enum</option>
                      <option value="int">int</option>
                      <option value="float">float</option>
                      <option value="bool">bool</option>
                    </select>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-4">
                <button
                  onClick={handleUpdateMetadata}
                  className="flex-1 bg-purple-500 text-white px-4 py-2 rounded hover:bg-purple-600"
                >
                  Save
                </button>
                <button
                  onClick={() => setShowMetadataPopup(false)}
                  className="flex-1 bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
