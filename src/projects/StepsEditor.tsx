import { Plus, X } from 'lucide-react';

// Edit the delivery steps used by a project roadmap.
export function StepsEditor({ steps, setSteps }) {
  return (
    <div className="steps-editor">
      {steps.map((step, index) => (
        <div className="step-editor-row" key={index}>
          <span className="step-editor-order">{String(index + 1).padStart(2, '0')}</span>
          <input
            aria-label={`Step ${index + 1} name`}
            value={step.name || ''}
            placeholder="Step name, e.g. Deployment"
            onChange={(e) =>
              setSteps((old) =>
                old.map((item, i) => (i === index ? { ...item, name: e.target.value } : item)),
              )
            }
          />
          <button
            type="button"
            className="icon-plain"
            aria-label="Remove step"
            disabled={steps.length === 1}
            onClick={() => setSteps((old) => old.filter((_, i) => i !== index))}
          >
            <X size={15} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="add-step-button"
        onClick={() => setSteps((old) => [...old, { name: '', description: '' }])}
      >
        <Plus size={14} /> Add project step
      </button>
    </div>
  );
}
