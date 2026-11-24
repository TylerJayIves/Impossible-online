import { useCallback, useEffect, useRef, useState } from "react";
import { emit, getToken, session, socket } from "./socket";

/** Owns the connection and the latest server snapshot. */
export function useGame() {
  const [state, setState] = useState(null);
  const [connected, setConnected] = useState(socket.connected);
  const [resuming, setResuming] = useState(!!session.room());
  const [reactions, setReactions] = useState([]);
  const [notice, setNotice] = useState(null);
  const offset = useRef(0);

  useEffect(() => {
    const token = getToken();

    const resume = () => {
      const code = session.room();
      if (!code) {
        setResuming(false);
        return;
      }
      socket.emit("resume", { code, token }, (res) => {
        if (res?.error) {
          session.setRoom(null);
          setState(null);
        }
        setResuming(false);
      });
    };

    const onConnect = () => {
      setConnected(true);
      resume();
    };
    const onDisconnect = () => setConnected(false);
    const onState = (s) => {
      offset.current = s.serverNow - Date.now();
      session.setRoom(s.code);
      setState(s);
    };
    const onReaction = (r) => {
      setReactions((list) => [...list.slice(-20), { ...r, left: 10 + Math.random() * 80 }]);
      setTimeout(() => setReactions((list) => list.filter((x) => x.id !== r.id)), 2600);
    };
    const onKicked = () => {
      session.setRoom(null);
      setState(null);
      setNotice("The host removed you from the game.");
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("state", onState);
    socket.on("reaction", onReaction);
    socket.on("kicked", onKicked);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("state", onState);
      socket.off("reaction", onReaction);
      socket.off("kicked", onKicked);
    };
  }, []);

  const send = useCallback((event, payload) => emit(event, payload), []);

  const createRoom = useCallback((name) => emit("createRoom", { name, token: getToken() }), []);
  const joinRoom = useCallback((code, name) => emit("joinRoom", { code, name, token: getToken() }), []);
  const leaveRoom = useCallback(async () => {
    await emit("leaveRoom");
    session.setRoom(null);
    setState(null);
  }, []);

  /** Server time, corrected for clock drift between this device and the server. */
  const now = useCallback(() => Date.now() + offset.current, []);

  return { state, connected, resuming, reactions, notice, setNotice, send, createRoom, joinRoom, leaveRoom, now };
}
