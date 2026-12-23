import { ContractProjectSearch } from './ContractProjectSearch';
import { FileText } from 'lucide-react';
import { LockKeyhole } from 'lucide-react';

// Choose a project and PDF for a new contract version.
export function ContractFields({
  role,
  projectList,
  contractProject,
  setContractProject,
  setFile,
  file,
}) {
  return (
    <>
      {role === 'Admin' ? (
        <ContractProjectSearch
          projects={projectList.filter((item) => item.serverId)}
          selected={contractProject}
          onSelect={setContractProject}
        />
      ) : (
        <div className="form-label">
          Project<strong>{contractProject?.name || 'No project selected'}</strong>
        </div>
      )}
      <label className="form-label">
        Contract name
        <input required name="name" placeholder="Project agreement" />
      </label>
      <label className="upload-drop">
        <input
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => setFile(e.target.files?.[0])}
        />
        <span className="upload-file-icon">
          <FileText size={21} />
        </span>
        <b>{file ? file.name : 'Choose a PDF or drop it here'}</b>
        <small>
          {file
            ? `${(file.size / 1024 / 1024).toFixed(1)} MB · Ready to upload`
            : 'PDF files up to 20 MB'}
        </small>
        <span className="upload-browse">Browse files</span>
      </label>
      <div className="form-note">
        <LockKeyhole size={16} />
        <span>
          Uploading sends the document to the client and project team for visibility. Any edits require
          admin approval before they take effect.
        </span>
      </div>
    </>
  );
}
