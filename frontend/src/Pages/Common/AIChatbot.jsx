import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { useSupabaseAuth } from '../../contexts/SupabaseAuthContext';
import { getTodayDate } from '../../utils/dateUtils';
import './AIChatbot.css';

// Loaded only when a reply carries flights: the cards pull in the flight
// pages' chunk, which every other page would otherwise download.
const ChatFlightCards = lazy(() => import('./chat/ChatFlightCards').catch(() => ({ default: () => null })));

const MAX_MESSAGE_LENGTH = 2000;
const STORE_KEY = 'jetsetters.chat.v1';
const KEPT_MESSAGES = 30;

const savedChat = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null');
    return Array.isArray(saved?.messages) ? saved : null;
  } catch {
    return null;
  }
};

const welcomeText = (isLoggedIn, userName) => (isLoggedIn && userName
  ? `Hi ${userName}! I'm the Jetsetters AI assistant. I can help you with your bookings, travel plans, and more. What would you like to know?`
  : 'Hi there! I\'m the Jetsetters AI assistant. How can I help you today?');

// Strip HTML tags client-side before sending to backend
const sanitizeInput = (text) => text.replace(/<[^>]*>/g, '').trim();

const AIChatbot = ({ isOpen, onClose }) => {
  const { user, session, isAuthenticated, loading } = useSupabaseAuth();
  const owner = user?.id || 'guest';
  const ownerRef = useRef(null);
  // A saved chat can hold the bot's answers about someone's bookings, so it is
  // shown only to the account (or guest) it was saved for.
  const [messages, setMessages] = useState(() => {
    const saved = savedChat();
    if (saved && (loading || saved.owner === owner)) {
      ownerRef.current = saved.owner;
      return saved.messages;
    }
    ownerRef.current = owner;
    return [];
  });
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesContainerRef = useRef(null);
  const initializedRef = useRef(false);

  const userName = user?.user_metadata?.first_name || user?.user_metadata?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || '';

  useEffect(() => {
    if (loading || ownerRef.current === owner) return;
    ownerRef.current = owner;
    setMessages([{ type: 'bot', content: welcomeText(isAuthenticated, userName) }]);
  }, [loading, owner, isAuthenticated, userName]);

  // Check authentication status — returns current state for callers
  const checkAuth = useCallback(() => {
    return isAuthenticated;
  }, [isAuthenticated]);

  // Initialize welcome message
  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      if (messages.length) return;
      setMessages([{ type: 'bot', content: welcomeText(checkAuth(), userName) }]);
    }
  }, [checkAuth, userName]);

  // Re-check auth when chat opens
  useEffect(() => {
    if (isOpen) {
      checkAuth();
    }
  }, [isOpen, checkAuth]);

  // Auto-scroll to bottom of messages
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ owner: ownerRef.current, messages: messages.slice(-KEPT_MESSAGES) }));
    } catch {
      return undefined;
    }
  }, [messages]);

  const scrollToBottom = () => {
    // Scroll only the messages container, not the whole document. The chatbot is
    // position:fixed, so scrollIntoView() here would scroll the page itself and
    // jump the user down into the footer.
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  };

  const handleInputChange = (e) => {
    setInputValue(e.target.value);
  };

  /**
   * Fetch with timeout and automatic retry.
   * Prevents hanging requests on serverless cold starts.
   */
  const fetchWithRetry = async (url, options, { timeout = 25000, retries = 1 } = {}) => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeout);

      try {
        const response = await fetch(url, {
        credentials: 'include',
          ...options,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        return response;
      } catch (err) {
        clearTimeout(timeoutId);

        // If this was the last attempt, throw
        if (attempt >= retries) throw err;

        // Wait briefly before retrying (cold start may have warmed up)
        await new Promise(resolve => setTimeout(resolve, 1000));
        console.log(`Chat API retry attempt ${attempt + 1}…`);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isTyping) return;
    if (!inputValue.trim()) return;
    if (inputValue.length > MAX_MESSAGE_LENGTH) return;

    // Re-check auth before sending (user may have logged in/out)
    checkAuth();

    // Client-side sanitize
    const cleanMessage = sanitizeInput(inputValue);
    if (!cleanMessage) return;

    // Add user message
    const userMessage = { type: 'user', content: cleanMessage };
    setMessages(prev => [...prev, userMessage]);

    // Store current input value and clear it
    const currentInput = inputValue;
    setInputValue('');

    // Show typing indicator
    setIsTyping(true);

    try {
      // Get auth token from Supabase session
      const token = session?.access_token || '';

      // Get or initialize session ID
      const sessionId = localStorage.getItem('chatSessionId');

      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      };

      const response = await fetchWithRetry('/api/chat/message', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sessionId: sessionId || undefined,
          message: cleanMessage,
          clientDate: getTodayDate(),
        })
      }, { timeout: 55000, retries: 0 });

      // Handle security validation errors from backend
      if (response.status === 400) {
        const errData = await response.json();
        const botResponse = {
          type: 'bot',
          content: errData.message || 'I couldn\'t process that message. Please try rephrasing.',
        };
        setMessages(prev => [...prev, botResponse]);
        return;
      }

      if (!response.ok) {
        throw new Error(`Server responded with ${response.status}`);
      }

      const data = await response.json();

      // Save session ID if provided by the backend and not already saved
      if (data.sessionId && !sessionId) {
        localStorage.setItem('chatSessionId', data.sessionId);
      }

      const botResponse = {
        type: 'bot',
        content: data.message || 'I\'m sorry, I couldn\'t process that right now.',
        ...(data.flightResults ? { flightResults: data.flightResults } : {}),
        ...(data.searchLink ? { searchLink: data.searchLink } : {}),
        ...(typeof data.loginLink === 'string' && data.loginLink.startsWith('/flights/search') ? { loginLink: data.loginLink } : {}),
      };

      setMessages(prev => [...prev, botResponse]);
    } catch (error) {
      console.error('Chat API Error:', error);

      let errorMessage;
      if (error.name === 'AbortError') {
        errorMessage = 'The request took too long. Please try again — it should be faster now.';
      } else {
        errorMessage = 'I\'m sorry, I am having trouble connecting to my servers right now. Please try again later.';
      }

      const errorResponse = {
        type: 'bot',
        content: errorMessage,
      };
      setMessages(prev => [...prev, errorResponse]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <div className="ai-chatbot-container">
      {/* Chat window */}
      {isOpen && (
        <div className="chatbot-window">
          <div className="chatbot-header">
            <div className="chatbot-title">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M2 12h20"></path>
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
              </svg>
              <span>Jetsetters Assistant</span>
            </div>
            <button type="button" className="chatbot-close" onClick={onClose} aria-label="Close chat">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>

          <div className="chatbot-messages" ref={messagesContainerRef}>
            {messages.map((message, index) => (
              <div
                key={index}
                className={`message ${message.type === 'bot' ? 'bot-message' : 'user-message'}`}
              >
                {message.type === 'bot' && (
                  <div className="bot-avatar">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10"></circle>
                      <path d="M2 12h20"></path>
                      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                    </svg>
                  </div>
                )}
                <div className="message-content">
                  {message.content}
                  {message.searchLink && (
                    <Link to={message.searchLink} className="chat-search-link">Search flights</Link>
                  )}
                  {message.loginLink && (
                    <Link to={message.loginLink} className="chat-search-link">Log in to see fares</Link>
                  )}
                  {message.flightResults && (
                    <Suspense fallback={null}>
                      <ChatFlightCards results={message.flightResults} sessionId={localStorage.getItem('chatSessionId')} />
                    </Suspense>
                  )}
                </div>
              </div>
            ))}

            {isTyping && (
              <div className="message bot-message">
                <div className="bot-avatar">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <path d="M2 12h20"></path>
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                  </svg>
                </div>
                <div className="typing-indicator">
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
              </div>
            )}
          </div>

          <form className="chatbot-input" onSubmit={handleSubmit}>
            <div className="input-wrapper">
              <input
                type="text"
                placeholder="Type your message..."
                value={inputValue}
                onChange={handleInputChange}
                maxLength={MAX_MESSAGE_LENGTH}
              />
              {inputValue.length > MAX_MESSAGE_LENGTH - 200 && (
                <span className="char-counter" style={{
                  position: 'absolute', right: '50px', bottom: '8px',
                  fontSize: '11px', color: inputValue.length >= MAX_MESSAGE_LENGTH ? '#e74c3c' : '#999'
                }}>
                  {inputValue.length}/{MAX_MESSAGE_LENGTH}
                </span>
              )}
            </div>
            <button type="submit" disabled={isTyping}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13"></line>
                <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
              </svg>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default AIChatbot;
