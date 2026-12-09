import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { LOGO } from "./brand";

/** The sign-in page: everything else in the app needs a logged-in user. */
export default function Login() {
  const { login, notice } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) { setErr("Enter your username and password"); return; }
    setBusy(true); setErr(null);
    try {
      await login(username.trim(), password);
    } catch (ex) {
      setErr(ex.status === 401 ? "Invalid username or password" : ex.message || "Could not reach the server");
      setPassword("");
    } finally { setBusy(false); }
  };

  return (
    <div className="login-wrap">
      <form className="panel login-card" onSubmit={submit}>
        <div className="brand" style={{ marginBottom: 18 }}>
          <div className="brand-mark">{LOGO}</div>
          <div className="brand-text">
            <h1>QuantEngine</h1>
            <div className="tagline">Sign in to continue</div>
          </div>
        </div>
        {notice && <div className="banner warn">{notice}</div>}
        <div style={{ marginBottom: 12 }}>
          <label htmlFor="login-user">Username</label>
          <input id="login-user" autoFocus autoComplete="username" value={username}
                 onChange={(e) => setUsername(e.target.value)} style={{ width: "100%" }} />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label htmlFor="login-pass">Password</label>
          <input id="login-pass" type="password" autoComplete="current-password" value={password}
                 onChange={(e) => setPassword(e.target.value)} style={{ width: "100%" }} />
        </div>
        {err && <div className="neg" style={{ marginBottom: 12, fontSize: 13 }}>{err}</div>}
        <button type="submit" disabled={busy} style={{ width: "100%" }}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </div>
  );
}
