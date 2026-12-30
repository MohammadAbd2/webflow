import Avatar from '../components/Avatar';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  LifeBuoy,
  LockKeyhole,
  MessageSquareText,
  MoreHorizontal,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { timeAgo } from '../utils/time';

// Send a request to the message center and surface any error it returns.
async function messageRequest(path, options = {}) {
  const response = await fetch(`/api/messages/${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${localStorage.getItem('stride_token')}`,
      'Content-Type': 'application/json',
    },
  });
  let data;
  try {
    data = await response.json();
  } catch {
    if (response.ok) throw new Error('The message center returned an invalid response.');
    data = {};
  }
  if (!response.ok)
    throw new Error(
      typeof data.detail === 'string'
        ? data.detail
        : 'The message center could not complete your request.',
    );
  if (!data || typeof data !== 'object')
    throw new Error('The message center returned an invalid response.');
  return data;
}

// Load conversations and send messages between workspace members.
export function Messages({ authUser, notify, initialConversationId = null }) {
  const [directory, setDirectory] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(initialConversationId);
  const [thread, setThread] = useState(null);
  const [search, setSearch] = useState('');
  const [recipientSearch, setRecipientSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [picker, setPicker] = useState(false);
  const [directoryState, setDirectoryState] = useState('loading');
  const [conversationState, setConversationState] = useState('loading');
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const active = conversations.find((chat) => chat.id === activeId);
  const messages = thread?.id === activeId ? thread.messages : [];
  useEffect(() => {
    if (initialConversationId !== null) setActiveId(initialConversationId);
  }, [initialConversationId]);
  useEffect(() => {
    if (!picker) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const rows = await messageRequest(`people?q=${encodeURIComponent(recipientSearch.trim())}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setDirectory(rows);
        setDirectoryState('ready');
      } catch {
        if (!controller.signal.aborted) setDirectoryState('error');
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [picker, recipientSearch]);
  useEffect(() => {
    const controller = new AbortController();
    let timer;

    // Refresh the conversation list or the messages in the active thread.
    async function load() {
      try {
        if (activeId !== null) {
          const data = await messageRequest(`conversations/${activeId}`, { signal: controller.signal });
          if (!controller.signal.aborted) setThread(data);
        }
        const chats = await messageRequest('conversations', { signal: controller.signal });
        if (controller.signal.aborted) return;
        setConversations(chats);
        setConversationState('ready');
      } catch {
        if (!controller.signal.aborted) setConversationState('error');
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 5000);
      }
    }
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [activeId, refresh]);

  // Open recipient search for a new conversation.
  function openPicker() {
    setRecipientSearch('');
    setDirectoryState('loading');
    setPicker(true);
  }

  // Switch to the selected thread and display its messages.
  function selectConversation(id) {
    if (id === activeId) return;
    setDraft('');
    setActiveId(id);
  }

  // Open a conversation with the chosen recipient.
  async function startConversation(person, support = false) {
    if (starting || sending) return;
    setStarting(true);
    try {
      const data = await messageRequest('conversations', {
        method: 'POST',
        body: JSON.stringify({ recipient_id: person?.id ?? null, support }),
      });
      selectConversation(data.id);
      setRefresh((value) => value + 1);
      setPicker(false);
    } catch (error) {
      notify(error.message);
    } finally {
      setStarting(false);
    }
  }

  // Post the draft message to the active conversation.
  async function send() {
    const body = draft.trim();
    if (!body || !active || sending || thread?.id !== active.id) return;
    setSending(true);
    try {
      const message = await messageRequest(`conversations/${active.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
      setThread((previous) =>
        previous?.id === active.id && !previous.messages.some((item) => item.id === message.id)
          ? { ...previous, messages: [...previous.messages, message] }
          : previous,
      );
      setDraft((current) => (current === draft ? '' : current));
      setRefresh((value) => value + 1);
    } catch (error) {
      notify(error.message);
    } finally {
      setSending(false);
    }
  }
  const visible = conversations.filter((c) =>
    `${c.person?.name || ''} ${c.subject || ''} ${c.last_message || ''}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <>
      <div className="welcome-row messages-title">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" /> TEAM CONVERSATIONS
          </div>
          <h1>Message center</h1>
          <p className="lead">Talk directly with anyone in your workspace, or contact support.</p>
        </div>
      </div>
      {conversationState === 'error' && (
        <p className="auth-error" role="alert">
          Could not refresh messages. Retrying shortly.
        </p>
      )}
      <div className="messages-layout">
        <aside className="panel conversation-sidebar">
          <div className="conversation-tools">
            <label className="conversation-search">
              <Search size={16} />
              <input
                placeholder="Search people or messages"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <button className="new-message-icon" title="New message" onClick={openPicker}>
              <Plus size={17} />
            </button>
          </div>
          <button
            className="support-contact"
            disabled={starting || sending}
            onClick={() => startConversation(null, true)}
          >
            <span>
              <LifeBuoy size={17} />
            </span>
            <span>
              <b>Contact support</b>
              <small>We usually reply within a few hours</small>
            </span>
            <ChevronRight size={15} />
          </button>
          <div className="conversation-label">
            RECENT MESSAGES <span>{conversations.length}</span>
          </div>
          <div className="conversation-list">
            {visible.map((c) => (
              <button
                key={c.id}
                className={`conversation-row ${String(c.id) === String(activeId) ? 'active' : ''}`}
                disabled={sending}
                onClick={() => selectConversation(c.id)}
              >
                <Avatar
                  id={c.person?.id}
                  name={c.person?.name || c.subject}
                  image={c.person?.profile_photo_url}
                  size="conversation-avatar"
                />
                <span className="conversation-copy">
                  <span>
                    <b>{c.person?.name || c.subject || 'Conversation'}</b>
                    <time>{timeAgo(c.last_message_at)}</time>
                  </span>
                  <small>{c.last_message || 'Start a conversation'}</small>
                </span>
                {c.unread_count > 0 && <i className="conversation-unread">{c.unread_count}</i>}
              </button>
            ))}
          </div>
          {visible.length === 0 && (
            <div className="conversation-empty">
              {conversationState === 'loading'
                ? 'Loading conversations…'
                : search
                  ? 'No conversations match that search.'
                  : 'No conversations yet.'}
            </div>
          )}
        </aside>
        <section className="panel message-thread">
          {active ? (
            <>
              <header className="thread-header">
                <Avatar
                  id={active.person?.id}
                  name={active.person?.name || active.subject}
                  image={active.person?.profile_photo_url}
                  size="thread-avatar"
                />
                <span>
                  <b>{active.person?.name || active.subject}</b>
                  <small>
                    <i /> {active.person?.role || 'Webflow workspace'}
                  </small>
                </span>
                <button
                  className="icon-plain"
                  title="Conversation details"
                  onClick={() =>
                    notify(
                      active.person ? `${active.person.name} · ${active.person.role}` : active.subject,
                    )
                  }
                >
                  <MoreHorizontal size={19} />
                </button>
              </header>
              <div className="thread-context">
                {active.kind === 'support' ? (
                  <>
                    <LifeBuoy size={14} /> Webflow Support · Workspace help
                  </>
                ) : (
                  <>
                    <LockKeyhole size={13} /> Private conversation · only participants can see these
                    messages
                  </>
                )}
              </div>
              <div className="message-scroll">
                {thread?.id !== activeId ? (
                  <div className="thread-empty">Loading conversation…</div>
                ) : messages.length === 0 ? (
                  <div className="thread-empty">
                    <span>
                      <MessageSquareText size={23} />
                    </span>
                    <b>Start the conversation</b>
                    <small>Messages and delivery updates will show here.</small>
                  </div>
                ) : (
                  messages.map((m) => {
                    const mine = m.sender_id === authUser.id;
                    return (
                      <div key={m.id} className={`message-line ${mine ? 'outgoing' : ''}`}>
                        <div className="message-bubble">
                          <p>{m.body}</p>
                          <span className="message-meta">
                            {new Date(m.created_at).toLocaleTimeString([], {
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                            {mine && (
                              <em className={m.status === 'read' ? 'read' : ''}>
                                {m.status === 'read' ? '✓✓' : m.status === 'delivered' ? '✓✓' : '✓'}{' '}
                                {m.status || 'sent'}
                              </em>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="composer">
                <textarea
                  aria-label="Message"
                  maxLength={10000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder="Write a message…"
                  rows={1}
                />
                <div>
                  <span>Enter to send · Shift + Enter for a new line</span>
                  <button
                    className="send-button"
                    aria-label="Send message"
                    disabled={sending || !draft.trim() || thread?.id !== activeId}
                    onClick={send}
                  >
                    <ArrowRight size={17} />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="thread-empty">
              <span>
                <MessageSquareText size={23} />
              </span>
              <b>Select a conversation</b>
              <small>Choose a person or contact support to get started.</small>
              <button className="primary-button" onClick={openPicker}>
                <Plus size={15} /> New message
              </button>
            </div>
          )}
        </section>
      </div>
      {picker && (
        <div
          className="recipient-overlay"
          onMouseDown={(e) => e.target === e.currentTarget && setPicker(false)}
        >
          <div
            className="recipient-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="New message"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setPicker(false);
            }}
          >
            <div className="recipient-heading">
              <span>
                <b>New message</b>
                <small>Choose someone from your workspace.</small>
              </span>
              <button
                className="icon-plain"
                aria-label="Close recipient picker"
                onClick={() => setPicker(false)}
              >
                <X size={18} />
              </button>
            </div>
            <label className="recipient-search">
              <Search size={15} />
              <input
                autoFocus
                aria-label="Find a recipient"
                placeholder="Search by name or email"
                value={recipientSearch}
                onChange={(e) => {
                  setDirectoryState('loading');
                  setRecipientSearch(e.target.value);
                }}
              />
            </label>
            <div className="recipient-list">
              {directoryState !== 'ready' || !directory.length ? (
                <p role="status" className="conversation-empty">
                  {directoryState === 'loading'
                    ? 'Searching…'
                    : directoryState === 'error'
                      ? 'Could not load recipients. Try searching again.'
                      : 'No other workspace members match.'}
                </p>
              ) : (
                directory.map((person) => (
                  <button
                    key={person.id}
                    disabled={starting || sending}
                    onClick={() => startConversation(person)}
                  >
                    <Avatar id={person.id} name={person.name} image={person.profile_photo_url} />
                    <span>
                      <b>{person.name}</b>
                      <small>{person.role}</small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                ))
              )}
            </div>
            <button
              className="support-contact recipient-support"
              disabled={starting || sending}
              onClick={() => startConversation(null, true)}
            >
              <span>
                <LifeBuoy size={17} />
              </span>
              <span>
                <b>Contact support</b>
                <small>Open a help request with Webflow support.</small>
              </span>
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
