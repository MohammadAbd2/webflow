export async function readApiResponse(response) {
  try {
    const body = await response.text();
    return body ? JSON.parse(body) : null;
  } catch {
    return null;
  }
}

export function responseErrorMessage(response, data, fallback) {
  if (typeof data?.detail === 'string') return data.detail;
  const status = `${response.status}${response.statusText ? ` ${response.statusText}` : ''}`;
  return `${fallback} (HTTP ${status}).`;
}