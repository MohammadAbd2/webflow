// Keep the employee directory and signed-in profile consistent after edits.
export function profileActions({ setApiPeople, authUser, setAuthUser, notify }) {
  // Submit project feedback and refresh ratings in the directory.
  const saveEmployeeRating = async (id, rating, projectId, service = 'Overall', comment = '') => {
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    const response = await fetch(`/api/employees/${id}/reviews`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating, service, comment, project_id: Number(projectId) }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || 'Could not save rating');
    const dir = await fetch('/api/employees', { headers: { Authorization: `Bearer ${token}` } });
    if (dir.ok) setApiPeople(await dir.json());
    return result;
  };

  // Save public profile changes and refresh the employee directory.
  const saveEmployeeProfile = async (id, data) => {
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    const response = await fetch('/api/employees/me/profile', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || 'Could not save profile');
    const dir = await fetch('/api/employees', { headers: { Authorization: `Bearer ${token}` } });
    if (dir.ok) setApiPeople(await dir.json());
    if (authUser?.id === result.id) {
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
    const response = await fetch('/api/users/me/profile-photo', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body,
    });
    const user = await response.json();
    if (!response.ok) throw new Error(user.detail || 'Could not save profile photo');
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
