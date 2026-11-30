// SP-Manager: tells the Local Agent every few seconds that SP-Manager is still open, so the agent can close the
// Customer Display soon after SP-Manager closes. Runs in a worker because browsers slow page timers in minimized windows.
let timer = null, config = null;
const beat = () => {
  if (!config) return;
  fetch(config.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.token },
    body: JSON.stringify({ interval: config.interval / 1000 }),
  }).catch(() => {});
};
self.onmessage = (event) => {
  config = event.data && event.data.url && event.data.token ? event.data : null;
  if (timer) clearInterval(timer);
  timer = null;
  if (!config) return;
  beat();
  timer = setInterval(beat, config.interval);
};
