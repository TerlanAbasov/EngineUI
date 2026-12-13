const fmtTime = (d) => d.toLocaleTimeString("en-GB", { hour12: false });

export default function ActivityLog({ entries, onClear }) {
  return (
    <div className="panel" style={{ position: "sticky", top: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>Activity <span className="count">({entries.length})</span></h3>
        {entries.length > 0 && <button className="secondary xs" onClick={onClear}>Clear</button>}
      </div>
      {entries.length === 0 ? (
        <div className="empty">Actions you send will show up here, newest first.</div>
      ) : (
        <div className="log-list" style={{ maxHeight: 560 }}>
          {entries.map((e) => {
            const failed = e.ok === false;
            return (
              <div key={e.id} className={`log-entry ${failed ? "err" : ""}`}>
                <div className="log-head">
                  <span>{e.label}</span>
                  <span>{fmtTime(e.time)}</span>
                </div>
                <div className={`log-msg ${failed ? "neg" : ""}`} style={{ whiteSpace: "pre-wrap" }}>{e.message}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
