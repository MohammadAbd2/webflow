import { ContractProjectSearch } from './ContractProjectSearch';
import { FileText } from 'lucide-react';
import { LockKeyhole } from 'lucide-react';

// Choose a project and PDF for a new contract version.
export function ContractFields({
  projectList,
  contractProject,
  setContractProject,
  setFile,
  file,
}) {
  return (
    <>
      <ContractProjectSearch
        projects={projectList.filter((item) => item.serverId)}
        selected={contractProject}
        onSelect={setContractProject}
      />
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
          Choose the project this PDF belongs to. Clients may submit a proposal, but only the product
          owner’s reviewed agreement can unlock work after both parties sign.
        </span>
      </div>
    </>
  );
}
