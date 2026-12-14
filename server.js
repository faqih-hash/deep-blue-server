
const http = require("http");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;
const rooms = new Map();

const server = http.createServer((req, res) => {
  res.writeHead(200, {
    "Content-Type": "application/json"
  });

  res.end(JSON.stringify({
    name: "DEEP BLUE Multiplayer Server",
    status: "online",
    rooms: rooms.size
  }));
});

const wss = new WebSocket.Server({
  server,
  maxPayload: 16384
});

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcast(room, data, except = null) {
  for (const player of room.players.values()) {
    if (player.ws !== except) {
      send(player.ws, data);
    }
  }
}

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;

  do {
    code = "";
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (rooms.has(code));

  return code;
}

function removePlayer(ws) {
  if (!ws.roomCode) return;

  const room = rooms.get(ws.roomCode);
  if (!room) return;

  room.players.delete(ws.playerId);

  broadcast(room, {
    type: "player_left",
    playerId: ws.playerId
  });

  if (room.players.size === 0) {
    rooms.delete(ws.roomCode);
  }

  ws.roomCode = null;
}

wss.on("connection", (ws) => {
  ws.playerId = null;
  ws.roomCode = null;

  send(ws, {
    type: "connected",
    message: "Welcome to DEEP BLUE"
  });

  ws.on("message", (raw) => {
    let data;

    try {
      data = JSON.parse(raw.toString());
    } catch {
      return send(ws, {
        type: "error",
        message: "Invalid JSON"
      });
    }

    if (!data || typeof data.type !== "string") return;

    if (data.type === "create_room") {
      if (ws.roomCode) {
        return send(ws, {
          type: "error",
          message: "Leave current room first"
        });
      }

      const code = makeCode();
      const playerId = require("crypto")
        .randomUUID();

      const room = {
        players: new Map()
      };

      room.players.set(playerId, {
        ws,
        name: String(data.name || "Player 1").slice(0, 20),
        state: null
      });

      rooms.set(code, room);

      ws.playerId = playerId;
      ws.roomCode = code;

      return send(ws, {
        type: "room_created",
        code,
        playerId
      });
    }

    if (data.type === "join_room") {
      if (ws.roomCode) {
        return send(ws, {
          type: "error",
          message: "Leave current room first"
        });
      }

      const code = String(data.code || "")
        .trim()
        .toUpperCase();

      const room = rooms.get(code);

      if (!room) {
        return send(ws, {
          type: "error",
          message: "Room not found"
        });
      }

      if (room.players.size >= 2) {
        return send(ws, {
          type: "error",
          message: "Room is full"
        });
      }

      const playerId = require("crypto")
        .randomUUID();

      room.players.set(playerId, {
        ws,
        name: String(data.name || "Player 2").slice(0, 20),
        state: null
      });

      ws.playerId = playerId;
      ws.roomCode = code;

      send(ws, {
        type: "room_joined",
        code,
        playerId,
        players: Array.from(room.players.entries()).map(
          ([id, p]) => ({
            id,
            name: p.name,
            state: p.state
          })
        )
      });

      broadcast(room, {
        type: "player_joined",
        player: {
          id: playerId,
          name: String(data.name || "Player 2").slice(0, 20)
        }
      }, ws);

      return;
    }

    if (data.type === "player_update") {
      if (!ws.roomCode || !ws.playerId) return;

      const room = rooms.get(ws.roomCode);
      if (!room) return;

      const player = room.players.get(ws.playerId);
      if (!player) return;

      const state = data.state;

      if (!state || typeof state !== "object") return;

      player.state = state;

      broadcast(room, {
        type: "player_update",
        playerId: ws.playerId,
        state
      }, ws);

      return;
    }

    if (data.type === "leave_room") {
      removePlayer(ws);

      ws.playerId = null;

      return send(ws, {
        type: "room_left"
      });
    }
  });

  ws.on("close", () => {
    removePlayer(ws);
  });

  ws.on("error", () => {
    removePlayer(ws);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("DEEP BLUE server running on port " + PORT);
});
          
