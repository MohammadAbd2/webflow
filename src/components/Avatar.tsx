import { people } from '../data/people';

// Render a profile photo when one is available, otherwise use the person's initials.
export default function Avatar({ id, size = '', image = '', name = '' }) {
  const key = String(id ?? '?');
  const person = people[key] || {
    name: name || key,
    initials:
      (name || key)
        .split(/\s+/)
        .map((part) => part[0])
        .slice(0, 2)
        .join('')
        .toUpperCase() || '?',
    tone: 'blue',
  };

  return (
    <span
      className={`avatar ${person.tone} ${size} ${image ? 'has-photo' : ''}`}
      title={name || person.name}
    >
      {image ? <img src={image} alt={`${name || person.name} profile`} /> : person.initials}
    </span>
  );
}
