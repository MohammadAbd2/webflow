import Avatar from '../components/Avatar';
import { useEffect, useState } from 'react';
import { people } from '../data/people';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  MessageSquareText,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';

// Show an employee profile and the actions available to its viewer.
export function EmployeeProfile({
  saveProfilePhoto,
  id,
  close,
  onContact,
  role,
  authUser,
  apiPeople = [],
  saveProfile,
  notify,
}) {
  const remote = apiPeople.find((user) => String(user.id) === String(id));
  const [fetchedPerson, setFetchedPerson] = useState(null);
  const p = remote || fetchedPerson || people[id];

  // Convert older portfolio titles and full case studies to the same editable format.
  const normalizeItem = (item) =>
    typeof item === 'string'
      ? { title: item, service: '', description: '', image_urls: [], external_urls: [] }
      : {
          title: item.title || '',
          service: item.service || '',
          description: item.description || '',
          image_urls: item.image_urls || [],
          external_urls: item.external_urls || [],
        };
  const [reviews, setReviews] = useState([]);
  const [article, setArticle] = useState(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [servicesDraft, setServicesDraft] = useState((p?.services || []).join(', '));
  const [portfolioDraft, setPortfolioDraft] = useState((p?.portfolio || []).map(normalizeItem));
  const [photoUrl, setPhotoUrl] = useState(p?.profile_photo_url || '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [photo, setPhoto] = useState(p?.profile_photo_url || '');
  useEffect(() => {
    if (remote || !/^[0-9]+$/.test(String(id))) return;
    const token = localStorage.getItem('stride_token');
    if (!token) return;
    let active = true;
    fetch(`/api/employees?q=${encodeURIComponent(id)}&limit=1`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (active) setFetchedPerson(rows.find((user) => String(user.id) === String(id)) || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id, remote]);
  useEffect(() => {
    if (!p) return;
    setServicesDraft((p.services || []).join(', '));
    setPortfolioDraft((p.portfolio || []).map(normalizeItem));
    setPhotoUrl(p.profile_photo_url || '');
  }, [id, p?.id]);
  useEffect(() => {
    const token = localStorage.getItem('stride_token');
    if (!token || !/^[0-9]+$/.test(String(id))) return;
    let active = true;
    fetch(`/api/employees/${id}/reviews`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (active) setReviews(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id]);
  if (!p)
    return (
      <div className="recipient-overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
        <div className="employee-profile-dialog profile-loading">
          <button className="icon-plain profile-close" onClick={close}>
            <X size={18} />
          </button>
          <Search size={22} />
          <b>Loading employee profile…</b>
        </div>
      </div>
    );
  const isOwnProfile = role === 'Employee' && (!authUser || String(authUser.id) === String(id));

  // Change one field without replacing the other case studies.
  const updatePortfolio = (index, key, value) =>
    setPortfolioDraft((old) => old.map((item, i) => (i === index ? { ...item, [key]: value } : item)));

  // Trim the profile fields and save the employee’s services and portfolio.
  const saveDetails = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await saveProfile?.(id, {
        services: servicesDraft
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        portfolio: portfolioDraft
          .filter((item) => item.title.trim())
          .map((item) => ({
            ...item,
            title: item.title.trim(),
            image_urls: (Array.isArray(item.image_urls)
              ? item.image_urls
              : String(item.image_urls || '').split(/\n/)
            )
              .map((x) => x.trim())
              .filter(Boolean),
            external_urls: (Array.isArray(item.external_urls)
              ? item.external_urls
              : String(item.external_urls || '').split(/\n/)
            )
              .map((x) => x.trim())
              .filter(Boolean),
          })),
        profile_photo_url: photoUrl.trim() || null,
      });
      setSaved(true);
    } catch (error) {
      notify(error.message);
    } finally {
      setSaving(false);
    }
  };

  // Upload a profile photo and apply its URL to the public profile.
  const upload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      notify('Profile photos must be 5 MB or smaller');
      return;
    }
    try {
      const user = await saveProfilePhoto(file);
      setPhoto(user.profile_photo_url);
      setPhotoUrl(user.profile_photo_url);
      await saveProfile?.(id, {
        services: p.services || [],
        portfolio: p.portfolio || [],
        profile_photo_url: user.profile_photo_url,
      });
      notify('Profile photo saved and shared with your team');
    } catch (error) {
      notify(error.message);
    }
  };
  const projects = Object.entries(people).length
    ? portfolioDraft.map(normalizeItem)
    : (p.portfolio || []).map(normalizeItem);
  const currentArticle = (article && projects.find((item) => item.title === article.title)) || article;
  const images = currentArticle?.image_urls || [];
  return (
    <div
      className="recipient-overlay profile-page-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className={`employee-profile-dialog profile-page ${article ? 'case-study-page' : ''}`}>
        <button className="icon-plain profile-close" aria-label="Close profile" onClick={close}>
          <X size={18} />
        </button>
        {article ? (
          <>
            <button
              className="profile-back-button"
              onClick={() => {
                setArticle(null);
                setSlideIndex(0);
              }}
            >
              <ChevronLeft size={16} /> Back to {p.name}'s profile
            </button>
            <div className="case-study-hero">
              <div className="case-study-image">
                {images.length ? (
                  <img
                    src={images[slideIndex % images.length]}
                    alt={`${currentArticle.title} showcase ${slideIndex + 1}`}
                  />
                ) : (
                  <div className="case-study-image-placeholder">
                    <FolderKanban size={34} />
                    <span>PROJECT SHOWCASE</span>
                  </div>
                )}
                {images.length > 1 && (
                  <div className="case-study-slideshow">
                    <button
                      aria-label="Previous image"
                      onClick={() =>
                        setSlideIndex((index) => (index - 1 + images.length) % images.length)
                      }
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <span>
                      {slideIndex + 1} / {images.length}
                    </span>
                    <button
                      aria-label="Next image"
                      onClick={() => setSlideIndex((index) => (index + 1) % images.length)}
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                )}
              </div>
              <div className="case-study-intro">
                <span className="profile-eyebrow">
                  CASE STUDY · {currentArticle.service || 'SELECTED WORK'}
                </span>
                <h1>{currentArticle.title}</h1>
                <p>
                  {currentArticle.description ||
                    'Project overview and delivery details will be added by this employee.'}
                </p>
                <div className="case-study-meta">
                  <Avatar id={id} image={p.profile_photo_url} name={p.name} />
                  <span>
                    <b>{p.name}</b>
                    <small>
                      Level {p.level || 1} · {currentArticle.service || p.role}
                    </small>
                  </span>
                </div>
                {currentArticle.external_urls?.length > 0 && (
                  <div className="case-study-links">
                    {currentArticle.external_urls.map((url, index) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer">
                        {index === 0 ? 'View live project' : 'Project link'} <ArrowRight size={14} />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="profile-eyebrow">
              EMPLOYEE PROFILE <span>· ID {p.id || id}</span>
            </div>
            <div className="profile-hero">
              <Avatar id={id} image={photo || p.profile_photo_url} name={p.name} />
              <span>
                <h2>{p.name}</h2>
                <small>
                  {p.primary_tag || p.role}
                  {p.tags?.length
                    ? ` · ${p.tags.map((tag) => tag.replaceAll('_', ' ')).join(' · ')}`
                    : ''}
                </small>
              </span>
              <span className="level-pill">Level {p.level || 1}</span>
            </div>
            <div className="profile-summary-row">
              <div className="profile-rating large">
                ★{' '}
                {reviews.length
                  ? `${(reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length).toFixed(1)} · ${reviews.length} reviews`
                  : Number(p.rating) > 0
                    ? Number(p.rating).toFixed(1)
                    : 'New'}{' '}
                <small>team feedback</small>
              </div>
              <span className="profile-id-chip">Employee ID {p.id || id}</span>
            </div>
            {isOwnProfile && (
              <div className="profile-editor">
                <div className="profile-editor-heading">
                  <div>
                    <span className="eyebrow">YOUR PUBLIC WORKSPACE PROFILE</span>
                    <h3>Make your experience easy to find</h3>
                    <p>Add services and project case studies clients can review.</p>
                  </div>
                  <Users size={20} />
                </div>
                <div className="profile-photo-editor">
                  <Avatar
                    id={id}
                    image={photo || p.profile_photo_url}
                    name={p.name}
                    size="profile-large-avatar"
                  />
                  <div>
                    <b>Profile photo</b>
                    <small>Square images work best · maximum 5 MB</small>
                    <label className="photo-upload">
                      {photo ? 'Choose another photo' : 'Upload a photo'}
                      <input type="file" accept="image/*" onChange={upload} />
                    </label>
                  </div>
                </div>
                <div className="profile-edit-grid">
                  <label>
                    Profile photo URL
                    <input
                      value={photoUrl}
                      onChange={(e) => setPhotoUrl(e.target.value)}
                      placeholder="https://your-image-url…"
                    />
                  </label>
                  <label>
                    Services
                    <input
                      value={servicesDraft}
                      onChange={(e) => setServicesDraft(e.target.value)}
                      placeholder="React, product design, SEO"
                    />
                    <small>Separate services with commas.</small>
                  </label>
                </div>
                <div className="portfolio-editor-heading">
                  <h4>Case studies</h4>
                  <button
                    className="secondary-button"
                    onClick={() =>
                      setPortfolioDraft((old) => [
                        ...old,
                        { title: '', service: '', description: '', image_urls: [], external_urls: [] },
                      ])
                    }
                  >
                    <Plus size={14} /> Add project
                  </button>
                </div>
                {portfolioDraft.map((item, index) => (
                  <div className="portfolio-edit-card" key={index}>
                    <div className="portfolio-edit-top">
                      <b>Case study {index + 1}</b>
                      <button
                        className="icon-square danger-icon"
                        aria-label="Remove case study"
                        onClick={() => setPortfolioDraft((old) => old.filter((_, i) => i !== index))}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="profile-edit-grid">
                      <label>
                        Project title
                        <input
                          value={item.title}
                          onChange={(e) => updatePortfolio(index, 'title', e.target.value)}
                          placeholder="Project name"
                        />
                      </label>
                      <label>
                        Service
                        <input
                          value={item.service}
                          onChange={(e) => updatePortfolio(index, 'service', e.target.value)}
                          placeholder="Frontend development"
                        />
                      </label>
                      <label className="profile-portfolio-field">
                        Description
                        <textarea
                          rows="3"
                          value={item.description}
                          onChange={(e) => updatePortfolio(index, 'description', e.target.value)}
                          placeholder="What was the goal, your contribution, and the outcome?"
                        />
                      </label>
                      <label>
                        Showcase image URLs
                        <textarea
                          rows="2"
                          value={(item.image_urls || []).join('\n')}
                          onChange={(e) =>
                            updatePortfolio(index, 'image_urls', e.target.value.split('\n'))
                          }
                          placeholder="One image URL per line"
                        />
                      </label>
                      <label>
                        External project URLs
                        <textarea
                          rows="2"
                          value={(item.external_urls || []).join('\n')}
                          onChange={(e) =>
                            updatePortfolio(index, 'external_urls', e.target.value.split('\n'))
                          }
                          placeholder="One live or case study URL per line"
                        />
                      </label>
                    </div>
                  </div>
                ))}
                <div className="profile-save-row">
                  <span>{saved ? 'Profile saved' : 'Changes appear in your employee profile.'}</span>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={saving}
                    onClick={saveDetails}
                  >
                    {saving ? 'Saving…' : saved ? 'Saved ✓' : 'Save profile'} <Check size={15} />
                  </button>
                </div>
              </div>
            )}
            <section className="profile-services-section">
              <h3>Services</h3>
              <div className="profile-services">
                {(p.services || []).length ? (
                  p.services.map((service) => {
                    const serviceReviews = reviews.filter((review) => review.service === service);
                    const average = serviceReviews.length
                      ? serviceReviews.reduce((sum, review) => sum + review.rating, 0) /
                        serviceReviews.length
                      : null;
                    return (
                      <div className="profile-service-row" key={service}>
                        <span>{service}</span>
                        <small>
                          {average
                            ? `★ ${average.toFixed(1)} · ${serviceReviews.length} project review${serviceReviews.length === 1 ? '' : 's'}`
                            : 'No project reviews yet'}
                        </small>
                      </div>
                    );
                  })
                ) : (
                  <small className="profile-muted">No services added yet.</small>
                )}
              </div>
            </section>
            <section className="profile-portfolio-section">
              <h3>Selected work</h3>
              <div className="portfolio-list">
                {projects.length ? (
                  projects.map((item, index) => (
                    <button
                      className="portfolio-card"
                      type="button"
                      key={`${item.title}-${index}`}
                      onClick={() => {
                        setArticle(item);
                        setSlideIndex(0);
                      }}
                    >
                      <span className="portfolio-art">
                        {item.image_urls?.[0] ? (
                          <img src={item.image_urls[0]} alt="" />
                        ) : (
                          <FolderKanban size={22} />
                        )}
                      </span>
                      <span className="portfolio-card-copy">
                        <b>{item.title}</b>
                        <small>{item.service || 'Case study'} · Open project article</small>
                      </span>
                      <ArrowRight size={16} />
                    </button>
                  ))
                ) : (
                  <small className="profile-muted">Portfolio projects will appear here.</small>
                )}
              </div>
            </section>
            {reviews.length > 0 && (
              <section className="profile-reviews-section">
                <h3>Project reviews</h3>
                <div className="profile-reviews-list">
                  {reviews.map((review) => (
                    <article key={review.id}>
                      <div>
                        <b>{review.service}</b>
                        <span>
                          {'★'.repeat(review.rating)}
                          {'☆'.repeat(5 - review.rating)}
                        </span>
                      </div>
                      <p>{review.comment || 'No written feedback was added.'}</p>
                      <small>
                        {review.client_name || 'Client'} · {review.project_name || 'Completed project'}
                      </small>
                    </article>
                  ))}
                </div>
              </section>
            )}
            <button
              className="primary-button profile-message"
              onClick={() => {
                close();
                onContact?.();
              }}
            >
              Contact teammate <MessageSquareText size={15} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
