import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import StreamView from "./components/StreamView";
import FlagsPage from "./components/FlagsPage";

// /stream/CODE#key is the host's spoiler-free stream view; everything else is the game.
const stream = window.location.pathname.match(/^\/stream\/([A-Za-z]{4})\/?$/);

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    {stream ? (
      <StreamView code={stream[1].toUpperCase()} streamKey={window.location.hash.slice(1)} />
    ) : /^\/flags\/?$/.test(window.location.pathname) ? (
      <FlagsPage />
    ) : (
      <App />
    )}
  </React.StrictMode>
);
