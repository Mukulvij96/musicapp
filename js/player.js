// Playback. On a laptop the browser itself becomes a Spotify speaker (Web Playback SDK).
// Phone browsers can't run the SDK, so there the app acts as a remote for the
// Spotify app (Spotify Connect). Both paths use the same Web API commands.
import { api } from './api.js?v=10';
import { getToken } from './auth.js?v=10';

export const isMobile =
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const state = {
  item: null,
  isPlaying: false,
  progress: 0,
  duration: 0,
  device: null,
  shuffle: false,
  repeat: 'off',
  volume: null,
  liked: false,
  updatedAt: 0,
};

let sdkPlayer = null;
let localDeviceId = null;
let devicePicker = null;
const listeners = new Set();

export const getLocalDeviceId = () => localDeviceId;
export const onChange = (cb) => listeners.add(cb);
export const setDevicePicker = (fn) => (devicePicker = fn);
const emit = () => listeners.forEach((cb) => cb(state));

export function currentProgress() {
  if (!state.isPlaying) return state.progress;
  return Math.min(state.duration, state.progress + (performance.now() - state.updatedAt));
}

export function initSdk(onError) {
  if (isMobile) return;
  window.onSpotifyWebPlaybackSDKReady = () => {
    sdkPlayer = new window.Spotify.Player({
      name: 'Vibe (this browser)',
      getOAuthToken: (cb) => getToken().then(cb).catch(() => {}),
      volume: 0.7,
    });
    sdkPlayer.addListener('ready', ({ device_id }) => {
      localDeviceId = device_id;
      emit();
      refresh();
    });
    sdkPlayer.addListener('not_ready', () => {
      localDeviceId = null;
      emit();
    });
    sdkPlayer.addListener('player_state_changed', (s) => {
      if (!s) return;
      const t = s.track_window?.current_track;
      if (t && state.device?.id === localDeviceId) {
        Object.assign(state, {
          isPlaying: !s.paused,
          progress: s.position,
          duration: s.duration,
          updatedAt: performance.now(),
        });
        emit();
      }
      scheduleRefresh(300);
    });
    sdkPlayer.addListener('account_error', () =>
      onError('Playing in the browser needs Spotify Premium. You can still control the Spotify app from here.'),
    );
    sdkPlayer.addListener('initialization_error', ({ message }) =>
      onError(`This browser can't play Spotify directly (${message}). Use the devices button to play on another device.`),
    );
    sdkPlayer.addListener('authentication_error', ({ message }) => onError(message));
    sdkPlayer.addListener('playback_error', ({ message }) => onError(message));
    sdkPlayer.connect();
  };
  const script = document.createElement('script');
  script.src = 'https://sdk.scdn.co/spotify-player.js';
  document.head.appendChild(script);
}

let refreshTimer;
export function scheduleRefresh(ms = 500) {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, ms);
}

export async function refresh() {
  let p;
  try {
    p = await api('/me/player');
  } catch {
    return;
  }
  const prevId = state.item?.id;
  if (!p) {
    Object.assign(state, { isPlaying: false, device: null, progress: currentProgress(), updatedAt: performance.now() });
  } else {
    Object.assign(state, {
      item: p.item || state.item,
      isPlaying: p.is_playing,
      progress: p.progress_ms || 0,
      duration: p.item?.duration_ms || state.duration,
      device: p.device,
      shuffle: p.shuffle_state,
      repeat: p.repeat_state,
      volume: p.device?.volume_percent ?? null,
      updatedAt: performance.now(),
    });
  }
  if (state.item?.id && state.item.id !== prevId && state.item.type === 'track') {
    state.liked = false;
    checkLiked(state.item.id);
  }
  emit();
}

export function startPolling() {
  refresh();
  setInterval(() => {
    if (!document.hidden) refresh();
  }, 5000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
}

async function checkLiked(id) {
  try {
    const [liked] = await api('/me/tracks/contains', { query: { ids: id } });
    if (state.item?.id === id) {
      state.liked = !!liked;
      emit();
    }
  } catch {
    /* not critical */
  }
}

async function pickDeviceId() {
  if (state.device?.id) return state.device.id;
  if (localDeviceId) return localDeviceId;
  const { devices = [] } = (await api('/me/player/devices')) || {};
  const active = devices.find((d) => d.is_active) || (devices.length === 1 ? devices[0] : null);
  return active?.id || null;
}

export async function playOn(deviceId, body) {
  await api('/me/player/play', { method: 'PUT', query: { device_id: deviceId }, body });
  scheduleRefresh(500);
}

// body: { context_uri, offset } or { uris, offset }
export async function play(body) {
  sdkPlayer?.activateElement?.();
  const deviceId = await pickDeviceId();
  if (!deviceId) return devicePicker?.(body);
  try {
    await playOn(deviceId, body);
  } catch (e) {
    if (e.status === 404) {
      state.device = null;
      return devicePicker?.(body);
    }
    throw e;
  }
}

export async function togglePlay() {
  sdkPlayer?.activateElement?.();
  if (!state.device) {
    const id = localDeviceId;
    if (!id) return devicePicker?.(null);
    await transfer(id, true);
    return;
  }
  const wasPlaying = state.isPlaying;
  state.progress = currentProgress();
  state.isPlaying = !wasPlaying;
  state.updatedAt = performance.now();
  emit();
  try {
    await api(wasPlaying ? '/me/player/pause' : '/me/player/play', { method: 'PUT' });
  } finally {
    scheduleRefresh(600);
  }
}

export async function next() {
  await api('/me/player/next', { method: 'POST' });
  scheduleRefresh(500);
}

export async function previous() {
  if (currentProgress() > 3000) return seek(0);
  await api('/me/player/previous', { method: 'POST' });
  scheduleRefresh(500);
}

export async function seek(ms) {
  state.progress = ms;
  state.updatedAt = performance.now();
  emit();
  await api('/me/player/seek', { method: 'PUT', query: { position_ms: Math.round(ms) } });
  scheduleRefresh(800);
}

export async function toggleShuffle() {
  const next = !state.shuffle;
  state.shuffle = next;
  emit();
  await api('/me/player/shuffle', { method: 'PUT', query: { state: next } });
}

export async function cycleRepeat() {
  const order = ['off', 'context', 'track'];
  const next = order[(order.indexOf(state.repeat) + 1) % order.length];
  state.repeat = next;
  emit();
  await api('/me/player/repeat', { method: 'PUT', query: { state: next } });
}

let volumeTimer;
export function setVolume(percent) {
  state.volume = percent;
  clearTimeout(volumeTimer);
  volumeTimer = setTimeout(() => {
    api('/me/player/volume', { method: 'PUT', query: { volume_percent: Math.round(percent) } }).catch(() => {});
  }, 250);
}

export async function transfer(deviceId, playNow = state.isPlaying) {
  sdkPlayer?.activateElement?.();
  await api('/me/player', { method: 'PUT', body: { device_ids: [deviceId], play: playNow } });
  scheduleRefresh(800);
}

export async function toggleLike() {
  const id = state.item?.id;
  if (!id || state.item.type !== 'track') return;
  const liked = !state.liked;
  state.liked = liked;
  emit();
  await api('/me/tracks', { method: liked ? 'PUT' : 'DELETE', query: { ids: id } });
  return liked;
}
