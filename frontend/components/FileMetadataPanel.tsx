interface FileMetadata {
  filename: string;
  metadata: {
    columns: { name: string; dtype: string; related_files?: string[]; navigable?: boolean }[];
    uploaded_at: string;
    rows: number;
  };
}

interface FileMetadataPanelProps {
  fileMetadata: FileMetadata;
  navigableChanges: Record<string, boolean>;
  navigableSaveMessage: string;
  onToggleNavigable: (columnName: string, currentValue: boolean) => void;
  onSaveNavigable: () => void;
  onClose: () => void;
  typeChanges: Record<string, string>;
  onTypeChange: (columnName: string, newType: string) => void;
}

export default function FileMetadataPanel({
  fileMetadata,
  navigableChanges,
  navigableSaveMessage,
  onToggleNavigable,
  onSaveNavigable,
  onClose,
  typeChanges,
  onTypeChange
}: FileMetadataPanelProps) {
  return (
    <div className="mt-4 p-4 bg-transparent rounded-lg shadow">
      <div className="flex justify-between items-center mb-4">
        <h4 className="text-lg font-bold text-gray-900">Metadata: {fileMetadata.filename}</h4>
        <button
          onClick={onClose}
          className="text-gray-500 hover:text-gray-700 transition-colors"
        >
          ✕
        </button>
      </div>
      <div className="grid grid-cols-2 gap-4 mb-4">
        <div className="bg-white p-3 rounded-lg border border-gray-200">
          <p className="text-xs text-gray-500 mb-1">Total Rows</p>
          <p className="text-lg font-semibold text-gray-900">{fileMetadata.metadata.rows}</p>
        </div>
        <div className="bg-white p-3 rounded-lg border border-gray-200">
          <p className="text-xs text-gray-500 mb-1">Uploaded</p>
          <p className="text-sm font-medium text-gray-900">{new Date(fileMetadata.metadata.uploaded_at).toLocaleString()}</p>
        </div>
      </div>
      <p className="text-sm font-semibold text-gray-700 mb-2">Columns:</p>
      <div className="overflow-x-auto rounded-lg shadow">
        <table className="w-full">
          <thead>
            <tr className="bg-gradient-to-r from-blue-500 to-blue-600 text-white">
              <th className="px-4 py-2 text-left text-xs font-semibold">Name</th>
              <th className="px-4 py-2 text-left text-xs font-semibold">Type</th>
              <th className="px-4 py-2 text-left text-xs font-semibold">Also In</th>
              <th className="px-4 py-2 text-center text-xs font-semibold w-20">Link</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {fileMetadata.metadata.columns.map((col) => (
              <tr key={col.name} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-2 text-sm font-medium text-gray-900">{col.name}</td>
                <td className="px-4 py-2 text-sm text-gray-600">
                  <select
                    value={typeChanges[col.name] || col.dtype}
                    onChange={(e) => onTypeChange(col.name, e.target.value)}
                    className="border border-gray-300 rounded px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {col.dtype === 'str' || col.dtype === 'enum' ? (
                      <>
                        <option value="str">str</option>
                        <option value="enum">enum</option>
                      </>
                    ) : (
                      <>
                        <option value="int">int</option>
                        <option value="float">float</option>
                        <option value="str">str</option>
                      </>
                    )}
                  </select>
                </td>
                <td className="px-4 py-2 text-xs text-gray-600">
                  {col.related_files && col.related_files.length > 0
                    ? col.related_files.join(', ')
                    : '-'}
                </td>
                <td className="px-4 py-2 text-center">
                  {col.related_files && col.related_files.length > 0 ? (
                    <input
                      type="checkbox"
                      checked={navigableChanges[col.name] !== undefined ? navigableChanges[col.name] : (col.navigable !== false)}
                      onChange={() => onToggleNavigable(col.name, navigableChanges[col.name] !== undefined ? navigableChanges[col.name] : (col.navigable !== false))}
                      className="w-4 h-4 cursor-pointer text-blue-600 focus:ring-blue-500 rounded"
                    />
                  ) : (
                    <span className="text-gray-400">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button
          onClick={onSaveNavigable}
          disabled={Object.keys(navigableChanges).length === 0 && Object.keys(typeChanges).length === 0}
          className="bg-blue-500 text-white px-6 py-2 rounded-lg hover:bg-blue-600 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors font-medium"
        >
          Save Changes
        </button>
        {navigableSaveMessage && (
          <p className="text-sm text-green-600 font-medium">{navigableSaveMessage}</p>
        )}
      </div>
    </div>
  );
}
