import { readApiResponse, responseErrorMessage } from './readApiResponse.ts';

type WorkspaceRequestOptions = Omit<RequestInit, 'body'> & {
  data?: unknown;
  body?: BodyInit | null;
};

// Send a JSON request with the current account token and report API errors.
export async function workspaceRequest(path: string, options: WorkspaceRequestOptions = {}) {
  const { data, body, headers = {}, ...init } = options;
  const requestHeaders = new Headers(headers);
  const token = localStorage.getItem('stride_token');
  if (token) requestHeaders.set('Authorization', `Bearer ${token}`);
  else requestHeaders.delete('Authorization');
  if (data !== undefined) requestHeaders.set('Content-Type', 'application/json');
  if (typeof FormData !== 'undefined' && body instanceof FormData)
    requestHeaders.delete('Content-Type');
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: requestHeaders,
    body: data === undefined ? body : JSON.stringify(data),
  });
  const result = await readApiResponse(response);
  if (!response.ok) {
    throw new Error(responseErrorMessage(response, result, 'Request failed'));
  }
  if (result === null) throw new Error('The workspace returned an invalid response. Please try again.');
  return result;
}
