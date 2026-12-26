// CROSSWIRE — Networking layer.
// Primary: Trystero (@trystero-p2p/nostr) — serverless multi-relay WebRTC (better uptime than single PeerJS server).
// Fallback: PeerJS 1.5.5 public signaling server.
// Sim: In-memory local transport for solo testing.

import { APP_ID, NET_CONFIG } from './config.js';

export class NetTransport {
  constructor() {
    this.mode = 'none'; // 'nostr' | 'peerjs' | 'sim'
    this.isHost = false;
    this.roomCode = '';
    this.selfId = '';
    this.room = null;
    this.sendAction = null;
    this.peer = null;
    this.conns = new Map();
    this.hostConn = null;
    this.hostPeerId = null;
    this.onMessage = () => {};
    this.onPeerJoin = () => {};
    this.onPeerLeave = () => {};
    this.onStatus = () => {};
    this.closed = false;
    this.rttMs = null;
    this.pingTimer = 0;
  }

  async connect({ roomCode, isHost, selfId, transport = 'auto', onMessage, onPeerJoin, onPeerLeave, onStatus }) {
    this.close();
    this.closed = false;
    this.roomCode = roomCode;
    this.isHost = Boolean(isHost);
    this.selfId = selfId;
    this.onMessage = onMessage || (() => {});
    this.onPeerJoin = onPeerJoin || (() => {});
    this.onPeerLeave = onPeerLeave || (() => {});
    this.onStatus = onStatus || (() => {});

    if (transport === 'sim') {
      this.mode = 'sim';
      this.onStatus({ state: 'connected', transport: 'sim', detail: 'Local test sandbox' });
      return 'sim';
    }

    if (transport === 'peerjs') {
      return await this._connectPeerJs();
    }

    // Default / 'auto' / 'nostr': try Trystero Nostr multi-relay first, fallback to PeerJS
    try {
      return await this._connectNostr();
    } catch (err) {
      if (transport === 'nostr') throw err;
      this.onStatus({ state: 'fallback', transport: 'peerjs', detail: 'Switching to PeerJS backup...' });
      return await this._connectPeerJs();
    }
  }

  async _connectNostr() {
    this.onStatus({ state: 'connecting', transport: 'nostr', detail: 'Joining Nostr relays...' });
    const mod = await Promise.race([
      import(NET_CONFIG.trysteroNostrUrl),
      new Promise((_, rej) => setTimeout(() => rej(new Error('Relay import timeout')), 9000)),
    ]);
    if (this.closed) throw new Error('Closed');
    const joinRoom = mod.joinRoom;
    if (typeof joinRoom !== 'function') throw new Error('Invalid Trystero module');

    const room = joinRoom(
      {
        appId: APP_ID,
        rtcConfig: { iceServers: NET_CONFIG.iceServers },
      },
      `room-${this.roomCode}`
    );
    this.room = room;
    this.mode = 'nostr';

    const [sendMsg, onMsg] = room.makeAction('cwmsg');
    this.sendAction = sendMsg;

    onMsg((payload, peerId) => {
      if (!payload || typeof payload !== 'object') return;
      if (payload.t === 'host_announce' && payload.hostId) {
        this.hostPeerId = peerId;
      } else if (payload.t === 'ping' && this.isHost) {
        try { this.sendAction({ t: 'pong', ts: payload.ts }, peerId); } catch {}
        return;
      } else if (payload.t === 'pong' && typeof payload.ts === 'number') {
        this.rttMs = Math.max(0, Math.round(performance.now() - payload.ts));
        return;
      }
      this.onMessage(payload, peerId);
    });

    room.onPeerJoin((peerId) => {
      this.conns.set(peerId, true);
      if (this.isHost) {
        try { this.sendAction({ t: 'host_announce', hostId: this.selfId }, peerId); } catch {}
      }
      this.onPeerJoin(peerId);
    });

    room.onPeerLeave((peerId) => {
      this.conns.delete(peerId);
      if (peerId === this.hostPeerId) this.hostPeerId = null;
      this.onPeerLeave(peerId);
    });

    this.onStatus({ state: 'connected', transport: 'nostr', detail: 'Multi-relay WebRTC ready' });
    this._startPingLoop();
    return 'nostr';
  }

  async _connectPeerJs() {
    this.onStatus({ state: 'connecting', transport: 'peerjs', detail: 'Connecting PeerJS...' });
    const mod = await Promise.race([
      import(NET_CONFIG.peerJsCdn),
      new Promise((_, rej) => setTimeout(() => rej(new Error('PeerJS import timeout')), 9000)),
    ]);
    if (this.closed) throw new Error('Closed');
    const PeerCtor = mod.Peer || mod.default;
    if (!PeerCtor) throw new Error('PeerJS constructor missing');

    const hostId = `${NET_CONFIG.peerPrefix}${this.roomCode}`;
    const myPeerId = this.isHost ? hostId : `${hostId}-${this.selfId.slice(-6)}`;

    return await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) { settled = true; reject(new Error('PeerJS signaling timeout')); }
      }, 12000);

      const peer = new PeerCtor(myPeerId, {
        config: { iceServers: NET_CONFIG.iceServers },
        debug: 0,
      });
      this.peer = peer;
      this.mode = 'peerjs';

      peer.on('open', () => {
        if (this.isHost) {
          clearTimeout(timer);
          settled = true;
          this.onStatus({ state: 'connected', transport: 'peerjs', detail: 'PeerJS host online' });
          resolve('peerjs');
        } else {
          const conn = peer.connect(hostId, { reliable: true });
          this.hostConn = conn;
          this.hostPeerId = hostId;
          conn.on('open', () => {
            clearTimeout(timer);
            settled = true;
            this.conns.set(hostId, conn);
            this.onStatus({ state: 'connected', transport: 'peerjs', detail: 'Connected to host' });
            this._startPingLoop();
            this.onPeerJoin(hostId);
            resolve('peerjs');
          });
          conn.on('data', (data) => {
            if (data?.t === 'pong' && typeof data.ts === 'number') {
              this.rttMs = Math.max(0, Math.round(performance.now() - data.ts));
              return;
            }
            this.onMessage(data, hostId);
          });
          conn.on('close', () => {
            this.conns.delete(hostId);
            this.onPeerLeave(hostId);
          });
          conn.on('error', (err) => {
            if (!settled) { settled = true; clearTimeout(timer); reject(err); }
          });
        }
      });

      peer.on('connection', (conn) => {
        if (!this.isHost) return;
        conn.on('open', () => {
          this.conns.set(conn.peer, conn);
          this.onPeerJoin(conn.peer);
        });
        conn.on('data', (data) => {
          if (data?.t === 'ping') {
            try { conn.send({ t: 'pong', ts: data.ts }); } catch {}
            return;
          }
          this.onMessage(data, conn.peer);
        });
        conn.on('close', () => {
          this.conns.delete(conn.peer);
          this.onPeerLeave(conn.peer);
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        } else {
          this.onStatus({ state: 'warn', transport: 'peerjs', detail: String(err?.type || err?.message || err) });
        }
      });
    });
  }

  sendToHost(payload) {
    if (this.isHost || this.mode === 'sim') {
      this.onMessage(payload, this.selfId);
      return;
    }
    if (this.mode === 'nostr' && this.sendAction) {
      if (this.hostPeerId) {
        this.sendAction(payload, this.hostPeerId);
      } else {
        this.sendAction(payload);
      }
    } else if (this.mode === 'peerjs' && this.hostConn?.open) {
      this.hostConn.send(payload);
    }
  }

  sendToPeer(peerId, payload) {
    if (this.mode === 'sim') return;
    if (this.mode === 'nostr' && this.sendAction) {
      this.sendAction(payload, peerId);
    } else if (this.mode === 'peerjs') {
      const conn = this.conns.get(peerId);
      if (conn?.open) conn.send(payload);
    }
  }

  broadcast(payload) {
    if (this.mode === 'sim') return;
    if (this.mode === 'nostr' && this.sendAction) {
      this.sendAction(payload);
    } else if (this.mode === 'peerjs') {
      for (const conn of this.conns.values()) {
        if (conn?.open) conn.send(payload);
      }
    }
  }

  getPeerCount() {
    return this.conns.size;
  }

  _startPingLoop() {
    clearInterval(this.pingTimer);
    if (this.isHost || this.mode === 'sim') return;
    this.pingTimer = setInterval(() => {
      if (this.closed) return;
      this.sendToHost({ t: 'ping', ts: performance.now() });
    }, 2500);
  }

  getRttMs() {
    return this.rttMs;
  }

  close() {
    this.closed = true;
    clearInterval(this.pingTimer);
    this.pingTimer = 0;
    this.rttMs = null;
    if (this.room) {
      try { this.room.leave(); } catch {}
      this.room = null;
    }
    this.sendAction = null;
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    this.conns.clear();
    this.hostConn = null;
    this.hostPeerId = null;
    this.mode = 'none';
  }
}
