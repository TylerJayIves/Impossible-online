/** The host's spoiler-free stream view link for a room. */
export const streamUrl = (state) => (state?.streamKey ? `${window.location.origin}/stream/${state.code}#${state.streamKey}` : null);

/**
 * Opens the stream view in its own window, ready to capture in OBS.
 * "noopener" gives it its own browser process, so it can't slow down (or
 * reach into) the host's game tab.
 */
export function openStreamView(state) {
  const url = streamUrl(state);
  if (url) window.open(url, `impossible-stream-${state.code}`, "noopener,width=1280,height=720");
}
