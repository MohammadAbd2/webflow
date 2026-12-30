import { contractActions } from '../actions/contractActions.ts';
import { teamActions } from '../actions/teamActions.ts';

// Group contract and project-team decisions used by the approval workspace.
export function useApprovalActions({ contractOptions, teamOptions }) {
  return {
    ...contractActions(contractOptions),
    ...teamActions(teamOptions),
  };
}