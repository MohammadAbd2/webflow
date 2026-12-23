import { readApiResponse, responseErrorMessage } from './readApiResponse.js';

// Send a JSON request with the current account token and report API errors.
export async function workspaceRequest(path, options = {}) {
  const { data, ...init } = options;
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${localStorage.getItem('stride_token')}`,
      'Content-Type': 'application/json',
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await readApiResponse(response);
  if (!response.ok) {
    throw new Error(responseErrorMessage(response, result, 'Request failed'));
  }
  if (result === null) throw new Error('The workspace returned an invalid response. Please try again.');
  return result;
}
