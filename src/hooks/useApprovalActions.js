import { contractActions } from '../actions/contractActions.js';
import { teamActions } from '../actions/teamActions.js';

// Group contract and project-team decisions used by the approval workspace.
export function useApprovalActions({ contractOptions, teamOptions }) {
  return {
    ...contractActions(contractOptions),
    ...teamActions(teamOptions),
  };
}