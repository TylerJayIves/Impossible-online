import React, { useCallback, useEffect, useState } from "react";
import { serverUrl } from "../lib/socket";
import { FlagReport } from "./Flag";
import { Logo } from "./common";

const KEY_STORE = "impossible:adminKey";
const readKey = () => {
  try {
    return window.sessionStorage.getItem(KEY_STORE) || "";
  } catch {
    return "";
  }
};
const saveKey = (k) => {
  try {
    if (k) window.sessionStorage.setItem(KEY_STORE, k);
    else window.sessionStorage.removeItem(KEY_STORE);
  } catch {
    /* private mode */
  }
};

/**
 * /flags: every question players have flagged, across every game, read from
 * the database. Needs the server's ADMIN_KEY, which is kept only for this tab.
 */
export default function FlagsPage() {
  const [key, setKey] = useState(readKey);
  const [typed, setTyped] = useState("");
  const [days, setDays] = useState(0);
  const [flags, setFlags] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${serverUrl() || ""}/api/flags${days ? `?days=${days}` : ""}`, { headers: { authorization: `Bearer ${key}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFlags(null);
        setError(body.error || `Something went wrong (${res.status}).`);
        if (res.status === 401) {
          saveKey("");
          setKey("");
        }
      } else setFlags(body.flags);
    } catch {
      setError("Couldn't reach the server.");
    }
    setLoading(false);
  }, [key, days]);

  useEffect(() => {
    document.title = "Impossible · Flagged questions";
    load();
  }, [load]);

  const signIn = (e) => {
    e.preventDefault();
    saveKey(typed.trim());
    setKey(typed.trim());
    setTyped("");
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a href="/" aria-label="Back to the game">
          <Logo size="sm" />
        </a>
        {key && (
          <div className="flex items-center gap-2">
            <select className="rounded-xl bg-white/10 px-3 py-2 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Which flags">
              <option value={0}>All time</option>
              <option value={30}>Last 30 days</option>
              <option value={7}>Last 7 days</option>
            </select>
            <button className="btn-secondary px-3 py-2 text-sm" onClick={load} disabled={loading}>
              {loading ? "Loading…" : "Refresh"}
            </button>
            <button
              className="btn-secondary px-3 py-2 text-sm"
              onClick={() => {
                saveKey("");
                setKey("");
                setFlags(null);
              }}
            >
              Sign out
            </button>
          </div>
        )}
      </div>
      <h1 className="mt-8 font-display text-3xl">Flagged questions</h1>
      <p className="mt-1 text-white/60">Every question players have flagged at the reveal, across every game, most-flagged first.</p>

      {!key && (
        <form className="panel mt-6 flex flex-wrap items-end gap-3 p-5" onSubmit={signIn}>
          <label className="min-w-0 flex-1">
            <span className="label">Admin key</span>
            <input
              type="password"
              className="mt-1 w-full rounded-xl bg-white/10 px-4 py-3"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="current-password"
              placeholder="The ADMIN_KEY set on the server"
            />
          </label>
          <button className="btn-primary px-6 py-3" disabled={!typed.trim()}>
            Show flags
          </button>
        </form>
      )}
      {error && <p className="mt-6 rounded-2xl bg-neon-red/15 px-4 py-3 text-neon-red">{error}</p>}
      {flags && !flags.length && <p className="panel mt-6 p-5 text-white/70">No questions have been flagged{days ? ` in the last ${days} days` : " yet"}.</p>}
      {flags?.length > 0 && <FlagReport report={flags} note={`${flags.length} question${flags.length === 1 ? "" : "s"}. Copy list gives a checklist ready to paste into a GitHub issue.`} />}
    </div>
  );
}
