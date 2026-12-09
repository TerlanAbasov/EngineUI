// The logged-in session: { token, username, role, expiresAt } from POST /api/auth/login, kept in localStorage so a
// reload (or another tab) stays logged in until the token expires. Every DecisionEngine call sends the token as
// "Authorization: Bearer …"; a 401 clears the session and fires LOGGED_OUT_EVENT so the app returns to the login page.
const KEY = "qe.auth";
export const LOGGED_OUT_EVENT = "qe:logged-out";

const expired = (s) => !s || !s.token || (s.expiresAt && Date.parse(s.expiresAt) <= Date.now());

export function getSession() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (_) { /* unreadable: treat as logged out */ }
  if (s && expired(s)) {
    try { localStorage.removeItem(KEY); } catch (_) {}
    return null;
  }
  return s;
}

export function saveSession(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) { /* storage blocked: lasts until reload */ }
}

// reason: "logout" (the user asked) | "expired" (the server refused the token)
export function clearSession(reason = "logout") {
  try { localStorage.removeItem(KEY); } catch (_) {}
  window.dispatchEvent(new CustomEvent(LOGGED_OUT_EVENT, { detail: { reason } }));
}

export function authHeader() {
  const s = getSession();
  return s ? { Authorization: `Bearer ${s.token}` } : {};
}

export const SESSION_STORAGE_KEY = KEY;
