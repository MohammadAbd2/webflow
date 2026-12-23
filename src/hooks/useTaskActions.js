import { taskActions } from '../actions/taskActions.js';

// Keep task mutations out of the app shell while sharing its current state.
export function useTaskActions(options) {
  return taskActions(options);
}