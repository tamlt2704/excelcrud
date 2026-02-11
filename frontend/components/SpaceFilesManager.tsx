'use client';
import { useRouter } from 'next/navigation';
import FileMetadataPanel from './FileMetadataPanel';

interface FileMetadata {
  filename: string;
  metadata: {
    columns: { name: string; dtype: string; related_files?: string[]; navigable?: boolean }[];
    uploaded_at: string;
    rows: number;
  };
}

interface SpaceFilesManagerProps {
  spaceName: string;
  spaceId: string;
  spaceFiles: FileMetadata[];
  selectedFileMetadata: FileMetadata | null;
  navigableChanges: Record<string, boolean>;
  navigableSaveMessage: string;
  typeChanges: Record<string, string>;
  onSelectFile: (file: FileMetadata) => void;
  onDeleteFile: (filename: string) => void;
  onToggleNavigable: (columnName: string, currentValue: boolean) => void;
  onTypeChange: (columnName: string, newType: string) => void;
  onSaveNavigable: () => void;
  onCloseMetadata: () => void;
}

export default function SpaceFilesManager({
  spaceName,
  spaceId,
  spaceFiles,
  selectedFileMetadata,
  navigableChanges,
  navigableSaveMessage,
  typeChanges,
  onSelectFile,
  onDeleteFile,
  onToggleNavigable,
  onTypeChange,
  onSaveNavigable,
  onCloseMetadata
}: SpaceFilesManagerProps) {
  const router = useRouter();

  return (
    <div className="mt-6">
      <h3 className="text-xl font-bold mb-4">
        Files in: <span className="text-blue-600 bg-blue-50 px-3 py-1 rounded">{spaceName}</span>
      </h3>
      <div className="overflow-x-auto rounded-lg shadow">
        <table className="w-full">
          <thead>
            <tr className="bg-gradient-to-r from-blue-500 to-blue-600 text-white">
              <th className="px-6 py-3 text-left text-sm font-semibold">Filename</th>
              <th className="px-6 py-3 text-left text-sm font-semibold">Rows</th>
              <th className="px-6 py-3 text-left text-sm font-semibold">Uploaded</th>
              <th className="px-6 py-3 text-center text-sm font-semibold w-24">View</th>
              <th className="px-6 py-3 text-center text-sm font-semibold w-24">Delete</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {spaceFiles?.map((f) => (
              <tr key={f.filename} 
                  className={`transition-all duration-150 cursor-pointer ${selectedFileMetadata?.filename === f.filename ? 'bg-blue-50 border-l-4 border-blue-500 shadow-sm' : 'hover:bg-gray-50'}`}
                  onClick={() => onSelectFile(f)}>
                <td className="px-6 py-4">
                  <span className="font-medium text-gray-900">{f.filename}</span>
                </td>
                <td className="px-6 py-4">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                    {f.metadata.rows}
                  </span>
                </td>
                <td className="px-6 py-4 text-sm text-gray-600">{new Date(f.metadata.uploaded_at).toLocaleString()}</td>
                <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => {
                      const params = new URLSearchParams({
                        filename: f.filename,
                        permission: 'edit',
                        ...(spaceId && { spaceId })
                      });
                      router.push(`/view-data?${params.toString()}`);
                    }}
                    className="text-blue-600 hover:text-blue-800 transition-colors"
                    title="View"
                  >
                    <svg className="w-5 h-5 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  </button>
                </td>
                <td className="px-6 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => onDeleteFile(f.filename)}
                    className="text-red-600 hover:text-red-800 transition-colors"
                    title="Delete"
                  >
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
      {selectedFileMetadata && (
        <FileMetadataPanel
          fileMetadata={selectedFileMetadata}
          navigableChanges={navigableChanges}
          navigableSaveMessage={navigableSaveMessage}
          typeChanges={typeChanges}
          onToggleNavigable={onToggleNavigable}
          onTypeChange={onTypeChange}
          onSaveNavigable={onSaveNavigable}
          onClose={onCloseMetadata}
        />
      )}
    </div>
  );
}
