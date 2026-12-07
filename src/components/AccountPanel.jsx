import { useEffect, useState } from "react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";

const MIN_PASSWORD = 8;

function fmt(ts) {
  return ts ? new Date(ts).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

/** Change your own password. */
function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr(null); setMsg(null);
    if (next.length < MIN_PASSWORD) { setErr(`New password must be at least ${MIN_PASSWORD} characters`); return; }
    if (next !== confirm) { setErr("The new passwords do not match"); return; }
    setBusy(true);
    try {
      await api.changePassword(current, next);
      setCurrent(""); setNext(""); setConfirm("");
      setMsg("Password changed.");
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };

  return (
    <form className="panel" onSubmit={submit}>
      <h2 style={{ marginTop: 0 }}>Change password</h2>
      <div className="form-grid">
        <div><label>Current password</label>
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
        <div><label>New password</label>
          <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></div>
        <div><label>Repeat new password</label>
          <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
        <div><button type="submit" disabled={busy || !current || !next}>Change</button></div>
      </div>
      {err && <div className="neg" style={{ marginTop: 10 }}>{err}</div>}
      {msg && <div className="pos" style={{ marginTop: 10 }}>{msg}</div>}
    </form>
  );
}

/** ADMIN only: every account, add one, enable/disable, reset a password. */
function Users() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [draft, setDraft] = useState({ username: "", password: "", role: "USER" });
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.users().then(setUsers).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const run = async (fn, okMsg) => {
    setBusy(true); setErr(null); setMsg(null);
    try { await fn(); setMsg(okMsg); await load(); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };

  const create = (e) => {
    e.preventDefault();
    if (draft.password.length < MIN_PASSWORD) { setErr(`Password must be at least ${MIN_PASSWORD} characters`); return; }
    run(async () => {
      await api.createUser({ ...draft, username: draft.username.trim() });
      setDraft({ username: "", password: "", role: "USER" });
    }, `User ${draft.username.trim()} created.`);
  };

  const resetPassword = (u) => {
    const pw = window.prompt(`New password for ${u.username} (at least ${MIN_PASSWORD} characters):`);
    if (pw == null) return;
    if (pw.length < MIN_PASSWORD) { setErr(`Password must be at least ${MIN_PASSWORD} characters`); return; }
    run(() => api.resetUserPassword(u.username, pw), `Password of ${u.username} reset.`);
  };

  return (
    <div className="panel">
      <h2 style={{ marginTop: 0 }}>Users <span className="muted" style={{ fontSize: 13 }}>({users.length})</span></h2>
      <form className="form-grid" onSubmit={create} style={{ marginBottom: 14 }}>
        <div><label>Username</label>
          <input autoComplete="off" value={draft.username} onChange={(e) => setDraft({ ...draft, username: e.target.value })} /></div>
        <div><label>Password</label>
          <input type="password" autoComplete="new-password" value={draft.password}
                 onChange={(e) => setDraft({ ...draft, password: e.target.value })} /></div>
        <div><label>Role</label>
          <select value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })}>
            <option value="USER">USER</option>
            <option value="ADMIN">ADMIN</option>
          </select></div>
        <div><button type="submit" disabled={busy || !draft.username.trim() || !draft.password}>Add user</button></div>
      </form>
      {err && <div className="neg" style={{ marginBottom: 10 }}>{err}</div>}
      {msg && <div className="pos" style={{ marginBottom: 10 }}>{msg}</div>}
      <div className="table-scroll">
        <table>
          <thead>
            <tr><th>User</th><th>Role</th><th>Status</th><th>Created</th><th>Last login</th><th /></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.username}>
                <td>{u.username}{u.username === user.username && <span className="muted"> (you)</span>}</td>
                <td>{u.role}</td>
                <td><span className={`pill ${u.enabled ? "good" : "bad"}`}>{u.enabled ? "ENABLED" : "DISABLED"}</span></td>
                <td>{fmt(u.createdAt)}</td>
                <td>{fmt(u.lastLoginAt)}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <button className="secondary xs" disabled={busy} onClick={() => resetPassword(u)}>Reset password</button>{" "}
                  <button className="secondary xs" disabled={busy || u.username === user.username}
                          onClick={() => run(() => api.setUserEnabled(u.username, !u.enabled),
                            `User ${u.username} ${u.enabled ? "disabled" : "enabled"}.`)}>
                    {u.enabled ? "Disable" : "Enable"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AccountPanel() {
  const { user, isAdmin } = useAuth();
  return (
    <>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Account</h2>
        <div className="muted" style={{ fontSize: 13 }}>Signed in as <b style={{ color: "var(--ink)" }}>{user.username}</b> · {user.role}</div>
      </div>
      <ChangePassword />
      {isAdmin && <Users />}
    </>
  );
}
