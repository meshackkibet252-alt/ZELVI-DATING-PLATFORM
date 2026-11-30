
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from './lib/AuthContext'
import { apiRequest } from './lib/api'
import './Messages.css'

interface Message {
  id: string
  senderProfileId: string
  content: string
  status?: string
  createdAt: string
}

interface Conversation {
  matchId: string
  intent: string
  conversationId: string | null
  otherProfile: {
    id: string
    displayName: string
    photos: {
      id: string
      secureUrl: string
    }[]
  }
  lastMessage: Message | null
  createdAt: string
}

interface ConversationsResponse {
  conversations: Conversation[]
  count: number
}

interface MessagesResponse {
  conversationId: string
  messages: Message[]
  count: number
}

interface CreateConversationResponse {
  success: boolean
  conversation: {
    id: string
  }
}

interface SendMessageResponse {
  sent: boolean
  duplicate: boolean
  message: Message
  remainingCredits: number
}

interface JoinResponse {
  success: boolean
  error?: string
}

function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDate(value: string): string {
  const date = new Date(value)

  if (date.toDateString() === new Date().toDateString()) {
    return 'Today'
  }

  return date.toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
  })
}

export default function Messages() {
  const { profile, socket } = useAuth()

  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConversation, setActiveConversation] =
    useState<Conversation | null>(null)

  const [messages, setMessages] = useState<Message[]>([])
  const [messageInput, setMessageInput] = useState('')

  const [loadingConversations, setLoadingConversations] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [sending, setSending] = useState(false)

  const [error, setError] = useState('')
  const [credits, setCredits] = useState<number | null>(null)
  const [socketConnected, setSocketConnected] = useState(false)

  const bottomRef = useRef<HTMLDivElement>(null)
  const activeConversationRef = useRef<string | null>(null)
  const socketRef = useRef(socket)

  const myProfileId = profile?.id

  useEffect(() => {
    socketRef.current = socket
  }, [socket])

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({
      behavior: 'smooth',
    })
  }

  const loadConversations = useCallback(async () => {
    try {
      setLoadingConversations(true)
      setError('')

      const response =
        await apiRequest<ConversationsResponse>(
          '/api/messages/conversations',
        )

      setConversations(response.conversations || [])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load conversations.',
      )
    } finally {
      setLoadingConversations(false)
    }
  }, [])

  useEffect(() => {
    void loadConversations()
  }, [loadConversations])

  const appendMessage = useCallback((message: Message) => {
    setMessages((previous) => {
      if (previous.some((item) => item.id === message.id)) {
        return previous
      }

      return [...previous, message]
    })

    setConversations((previous) =>
      previous.map((conversation) =>
        conversation.conversationId ===
        activeConversationRef.current
          ? {
              ...conversation,
              lastMessage: message,
            }
          : conversation,
      ),
    )
  }, [])

  const selectConversation = useCallback(
    async (conversation: Conversation) => {
      try {
        setError('')
        setActiveConversation(conversation)
        setMessages([])
        setLoadingMessages(true)

        let conversationId = conversation.conversationId

        // Create a conversation if this match does not have one yet.
        if (!conversationId) {
          const created =
            await apiRequest<CreateConversationResponse>(
              '/api/messages/conversations',
              {
                method: 'POST',
                body: JSON.stringify({
                  matchId: conversation.matchId,
                }),
              },
            )

          conversationId = created.conversation.id

          conversation = {
            ...conversation,
            conversationId,
          }

          setActiveConversation(conversation)

          setConversations((previous) =>
            previous.map((item) =>
              item.matchId === conversation.matchId
                ? conversation
                : item,
            ),
          )
        }

        activeConversationRef.current = conversationId

        const response =
          await apiRequest<MessagesResponse>(
            `/api/messages/${encodeURIComponent(conversationId)}`,
          )

        if (activeConversationRef.current !== conversationId) {
          return
        }

        setMessages(response.messages || [])

        const currentSocket = socketRef.current

        if (currentSocket) {
          if (currentSocket.connected) {
            currentSocket.emit(
              'conversation:join',
              conversationId,
              (result: JoinResponse) => {
                if (!result.success) {
                  setError(
                    result.error || 'Unable to join live conversation.',
                  )
                }
              },
            )
          }
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to open this conversation.',
        )
      } finally {
        setLoadingMessages(false)
      }
    },
    [],
  )

  // Keep track of Socket.IO connection state.
  useEffect(() => {
    if (!socket) {
      setSocketConnected(false)
      return
    }

    const onConnect = () => {
      setSocketConnected(true)

      const conversationId = activeConversationRef.current

      if (conversationId) {
        socket.emit(
          'conversation:join',
          conversationId,
          (result: JoinResponse) => {
            if (!result.success) {
              setError(
                result.error || 'Unable to reconnect to conversation.',
              )
            }
          },
        )
      }
    }

    const onDisconnect = () => {
      setSocketConnected(false)
    }

    const onNewMessage = (message: Message & {
      conversationId: string
    }) => {
      if (
        message.conversationId === activeConversationRef.current
      ) {
        appendMessage(message)
      }

      void loadConversations()
    }

    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    socket.on('message:new', onNewMessage)

    setSocketConnected(socket.connected)

    if (socket.connected && activeConversationRef.current) {
      socket.emit(
        'conversation:join',
        activeConversationRef.current,
        () => {},
      )
    }

    return () => {
      socket.off('connect', onConnect)
      socket.off('disconnect', onDisconnect)
      socket.off('message:new', onNewMessage)

      const conversationId = activeConversationRef.current

      if (conversationId && socket.connected) {
        socket.emit('conversation:leave', conversationId)
      }
    }
  }, [socket, appendMessage, loadConversations])

  // Scroll when new messages arrive.
  useEffect(() => {
    scrollToBottom()
  }, [messages])

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const content = messageInput.trim()
    const conversationId = activeConversationRef.current

    if (!content || !conversationId || sending) {
      return
    }

    if (content.length > 5000) {
      setError('Messages cannot exceed 5,000 characters.')
      return
    }

    try {
      setSending(true)
      setError('')

      const response =
        await apiRequest<SendMessageResponse>(
          `/api/messages/${encodeURIComponent(conversationId)}`,
          {
            method: 'POST',
            body: JSON.stringify({
              content,
              idempotencyKey: crypto.randomUUID(),
            }),
          },
        )

      appendMessage(response.message)
      setMessageInput('')
      setCredits(response.remainingCredits)

      void loadConversations()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to send your message.',
      )
    } finally {
      setSending(false)
    }
  }

  function openConversation(conversation: Conversation) {
    const previousId = activeConversationRef.current

    if (previousId && socketRef.current?.connected) {
      socketRef.current.emit('conversation:leave', previousId)
    }

    activeConversationRef.current = null
    void selectConversation(conversation)
  }

  if (!myProfileId) {
    return (
      <div className="messages-state">
        Your profile is not available. Please complete your profile first.
      </div>
    )
  }

  return (
    <section className="messages-section">
      <div className="messages-heading">
        <div>
          <span className="messages-eyebrow">STAY CONNECTED</span>
          <h2>Messages</h2>
          <p>Continue conversations with your connections.</p>
        </div>

        <div className="messages-connection">
          <span
            className={`connection-dot ${
              socketConnected ? 'online' : 'offline'
            }`}
          />
          {socketConnected ? 'Live connection' : 'Connecting...'}
        </div>
      </div>

      {error && (
        <div className="messages-error">
          {error}
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      <div className="messages-layout">
        <aside className="conversation-sidebar">
          <div className="conversation-sidebar-heading">
            <h3>Conversations</h3>
            <span>{conversations.length}</span>
          </div>

          {loadingConversations ? (
            <div className="messages-state">
              Loading conversations...
            </div>
          ) : conversations.length === 0 ? (
            <div className="messages-empty">
              <div className="messages-empty-icon">♡</div>
              <h4>No conversations yet</h4>
              <p>
                When you match with someone, you can start chatting here.
              </p>
            </div>
          ) : (
            <div className="conversation-list">
              {conversations.map((conversation) => {
                const selected =
                  activeConversation?.matchId === conversation.matchId

                const photo =
                  conversation.otherProfile.photos?.[0]?.secureUrl

                return (
                  <button
                    type="button"
                    key={conversation.matchId}
                    className={`conversation-item ${
                      selected ? 'selected' : ''
                    }`}
                    onClick={() => openConversation(conversation)}
                  >
                    <div className="conversation-avatar">
                      {photo ? (
                        <img
                          src={photo}
                          alt={conversation.otherProfile.displayName}
                        />
                      ) : (
                        <span>
                          {conversation.otherProfile.displayName
                            .charAt(0)
                            .toUpperCase()}
                        </span>
                      )}
                    </div>

                    <div className="conversation-info">
                      <strong>
                        {conversation.otherProfile.displayName}
                      </strong>
                      <p>
                        {conversation.lastMessage?.content ||
                          'You are connected. Say hello!'}
                      </p>
                    </div>

                    {conversation.lastMessage && (
                      <time>
                        {formatDate(
                          conversation.lastMessage.createdAt,
                        )}
                      </time>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </aside>

        <main className="chat-panel">
          {!activeConversation ? (
            <div className="chat-welcome">
              <div className="chat-welcome-icon">♡</div>
              <h3>Your conversations</h3>
              <p>
                Select someone from the list to start chatting.
              </p>
            </div>
          ) : (
            <>
              <header className="chat-header">
                <div className="chat-header-person">
                  <div className="conversation-avatar">
                    {activeConversation.otherProfile.photos?.[0]
                      ?.secureUrl ? (
                      <img
                        src={
                          activeConversation.otherProfile.photos[0]
                            .secureUrl
                        }
                        alt={activeConversation.otherProfile.displayName}
                      />
                    ) : (
                      <span>
                        {activeConversation.otherProfile.displayName
                          .charAt(0)
                          .toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div>
                    <strong>
                      {activeConversation.otherProfile.displayName}
                    </strong>
                    <p>
                      {socketConnected
                        ? 'Connected'
                        : 'Reconnecting...'}
                    </p>
                  </div>
                </div>

                <div className="chat-credit">
                  {credits !== null
                    ? `${credits} credits remaining`
                    : 'Messages use 1 credit'}
                </div>
              </header>

              <div className="chat-messages">
                {loadingMessages ? (
                  <div className="messages-state">
                    Loading messages...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="chat-first-message">
                    <span>♡</span>
                    <h4>Start a conversation</h4>
                    <p>
                      Send a friendly message to{' '}
                      {activeConversation.otherProfile.displayName}.
                    </p>
                  </div>
                ) : (
                  messages.map((message) => {
                    const mine =
                      message.senderProfileId === myProfileId

                    return (
                      <div
                        key={message.id}
                        className={`message-row ${
                          mine ? 'mine' : 'theirs'
                        }`}
                      >
                        <div className="message-bubble">
                          <p>{message.content}</p>
                          <time>{formatTime(message.createdAt)}</time>
                        </div>
                      </div>
                    )
                  })
                )}

                <div ref={bottomRef} />
              </div>

              <form
                className="chat-composer"
                onSubmit={sendMessage}
              >
                <textarea
                  value={messageInput}
                  onChange={(event) =>
                    setMessageInput(event.target.value)
                  }
                  placeholder="Write a message..."
                  maxLength={5000}
                  rows={1}
                  disabled={sending || loadingMessages}
                />

                <button
                  type="submit"
                  disabled={
                    sending ||
                    !messageInput.trim() ||
                    loadingMessages
                  }
                >
                  {sending ? 'Sending...' : 'Send'}
                  <span>➤</span>
                </button>
              </form>

              <div className="chat-composer-note">
                Each sent message uses 1 credit.
              </div>
            </>
          )}
        </main>
      </div>
    </section>
  )
}
