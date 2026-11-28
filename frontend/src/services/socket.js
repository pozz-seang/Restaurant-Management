import { io } from 'socket.io-client';
import { API_BASE_URL, BACKEND_ORIGIN } from './api';

function resolveSocketUrl() {
  const envSocket = import.meta.env.VITE_SOCKET_URL?.trim();
  if (envSocket) {
    return envSocket;
  }

  // In Vite dev server or same-origin reverse proxy (e.g. VITE_API_URL=/api),
  // connect via window.location.origin so /socket.io proxies cleanly.
  if (
    (import.meta.env.DEV || API_BASE_URL.startsWith('/')) &&
    typeof window !== 'undefined' &&
    window.location?.origin
  ) {
    return window.location.origin;
  }

  return BACKEND_ORIGIN || 'http://localhost:5000';
}

const SOCKET_URL = resolveSocketUrl();

let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
  }
  return socket;
}
