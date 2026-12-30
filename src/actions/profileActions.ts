import { workspaceRequest } from '../api/workspaceRequest';

// Keep the employee directory and signed-in profile consistent after edits.
export function profileActions({ setApiPeople, authUser, setAuthUser, notify }) {
  // Submit project feedback and refresh ratings in the directory.
  const saveEmployeeRating = async (id, rating, projectId, service = 'Overall', comment = '') => {
    const review = await workspaceRequest(`/employees/${id}/reviews`, {
      method: 'POST',
      data: { rating, service, comment, project_id: Number(projectId) },
    });
    setApiPeople(await workspaceRequest('/employees'));
    return review;
  };

  // Save public profile changes and refresh the employee directory.
  const saveEmployeeProfile = async (id, data) => {
    const result = await workspaceRequest('/employees/me/profile', {
      method: 'PATCH',
      data,
    });
    setApiPeople(await workspaceRequest('/employees'));
    if (String(authUser?.id) === String(result.id)) {
      setAuthUser(result);
      localStorage.setItem('stride_user', JSON.stringify(result));
    }
    notify('Employee profile saved');
  };

  // Upload a photo and update both the session and the employee directory.
  const saveProfilePhoto = async (file) => {
    const token = localStorage.getItem('stride_token');
    if (!token) throw new Error('Sign in to update your profile photo');
    const body = new FormData();
    body.append('file', file);
    const user = await workspaceRequest('/users/me/profile-photo', { method: 'POST', body });
    setAuthUser((current) => {
      if (current?.id !== user.id) return current;
      localStorage.setItem('stride_user', JSON.stringify(user));
      return user;
    });
    setApiPeople((current) =>
      current.map((person) => (person.id === user.id ? { ...person, ...user } : person)),
    );
    return user;
  };
  return { saveEmployeeRating, saveEmployeeProfile, saveProfilePhoto };
}
