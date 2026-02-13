// server.js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { performance } = require('perf_hooks');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const html = `
<!DOCTYPE html>
<html lang="az">
<head>
  <meta charset="UTF-8">
  <title>Coding Duel</title>
  <style>
    body { 
      background: #0d1117; 
      color: #c9d1d9; 
      font-family: -apple-system, BlinkMacOSystemFont, "Segoe UI", sans-serif; 
      margin: 0; 
      height: 100vh; 
      overflow: hidden;
    }
    #login-screen, #game-screen { 
      position: absolute; 
      inset: 0; 
      display: flex; 
      flex-direction: column; 
      align-items: center; 
      justify-content: center; 
      transition: opacity 0.4s;
    }
    #game-screen { opacity: 0; pointer-events: none; }
    #login-screen { background: #0d1117; }
    .hidden { opacity: 0; pointer-events: none; }
    .visible { opacity: 1; pointer-events: auto; }

    input, button { 
      padding: 12px 16px; 
      margin: 10px; 
      width: 280px; 
      border-radius: 6px; 
      border: 1px solid #30363d; 
      background: #161b22; 
      color: white; 
      font-size: 16px;
    }
    button { 
      background: #238636; 
      border: none; 
      cursor: pointer; 
      font-weight: bold;
    }
    button:hover { background: #2ea043; }
    button:disabled { background: #21262d; cursor: not-allowed; }

    #container { 
      display: flex; 
      height: 100%; 
      max-width: 1200px; 
      margin: 0 auto; 
      padding: 20px; 
      gap: 30px;
    }
    #editor-pane, #battle-pane { 
      flex: 1; 
      background: #161b22; 
      border-radius: 10px; 
      padding: 20px; 
    }
    #code { 
      width: 100%; 
      height: 380px; 
      background: #0d1117; 
      color: #c9d1d9; 
      border: 1px solid #30363d; 
      border-radius: 6px; 
      padding: 12px; 
      font-family: 'Consolas', monospace; 
      font-size: 15px;
      resize: none;
    }
    .hp-bar { 
      height: 24px; 
      background: #238636; 
      border-radius: 6px; 
      transition: width 0.6s ease;
      margin-top: 6px;
    }
    #log { 
      height: 180px; 
      overflow-y: auto; 
      background: #0d1117; 
      border: 1px solid #30363d; 
      border-radius: 6px; 
      padding: 12px; 
      margin-top: 12px;
    }
    #log p { margin: 6px 0; font-size: 14px; }
    #game-over { 
      position: fixed; 
      inset: 0; 
      background: rgba(0,0,0,0.85); 
      display: none; 
      align-items: center; 
      justify-content: center; 
      font-size: 48px; 
      font-weight: bold;
    }
  </style>
</head>
<body>

  <div id="login-screen">
    <h1>Coding Duel</h1>
    <input id="nickname" placeholder="Nickname" autocomplete="off">
    <input id="password" type="password" placeholder="Parol" autocomplete="off">
    <button id="login-btn">Giriş et</button>
    <p id="login-error" style="color:#f85149; min-height:24px;"></p>
  </div>

  <div id="game-screen" class="hidden">
    <div id="container">
      <div id="editor-pane">
        <h2>Tapşırıq</h2>
        <p id="challenge">Oyun başlayır...</p>
        <textarea id="code"></textarea>
        <button id="submit">Kod göndər</button>
      </div>

      <div id="battle-pane">
        <h2>Döyüş</h2>
        <div>Sən: <div id="you-hp" class="hp-bar" style="width:100%"></div></div>
        <div>Rəqib: <div id="opp-hp" class="hp-bar" style="width:100%"></div></div>
        <div id="log"></div>
      </div>
    </div>
  </div>

  <div id="game-over">Oyun Bitdi! <span id="result"></span></div>

  <script src="/socket.io/socket.io.js"></script>
  <script>
    let socket = null;
    let myPlayer = null;

    const nicknameInput = document.getElementById('nickname');
    const passwordInput = document.getElementById('password');
    const loginBtn = document.getElementById('login-btn');
    const errorEl = document.getElementById('login-error');

    function showGame() {
      document.getElementById('login-screen').classList.add('hidden');
      document.getElementById('game-screen').classList.remove('hidden');
      document.getElementById('game-screen').style.opacity = '1';
      document.getElementById('game-screen').style.pointerEvents = 'auto';
    }

    function login() {
      const nick = nicknameInput.value.trim();
      const pass = passwordInput.value.trim();

      if (!nick || !pass) {
        errorEl.textContent = "Nickname və parol yazmalısınız";
        return;
      }

      let users = JSON.parse(localStorage.getItem('duelUsers') || '[]');

      const existing = users.find(u => u.nickname === nick);

      if (existing) {
        if (existing.password !== pass) {
          errorEl.textContent = "Parol yanlışdır";
          return;
        }
      } else {
        // Yeni istifadəçi → avto-qeydiyyat
        users.push({ nickname: nick, password: pass });
        localStorage.setItem('duelUsers', JSON.stringify(users));
      }

      localStorage.setItem('duelCurrentUser', nick);
      errorEl.textContent = "";
      showGame();

      // Socket bağlantısını yalnız login-dən sonra açırıq
      socket = io();

      socket.on('connect', () => {
        socket.emit('join_queue');
      });

      socket.on('game_start', (data) => {
        myPlayer = data.myPlayer;
        document.getElementById('challenge').textContent = data.description;
      });

      document.getElementById('submit').onclick = () => {
        const code = document.getElementById('code').value;
        socket.emit('code_submit', code);
      };

      socket.on('submission_error', (data) => {
        appendLog('Xəta: ' + data.message);
      });

      socket.on('incorrect_output', () => {
        appendLog('Yanlış nəticə');
      });

      socket.on('update_hp', (data) => {
        const myHp   = myPlayer === 0 ? data.hp1 : data.hp2;
        const oppHp  = myPlayer === 0 ? data.hp2 : data.hp1;
        document.querySelector('#you-hp').style.width = myHp + '%';
        document.querySelector('#opp-hp').style.width = oppHp + '%';
      });

      socket.on('damage_dealt', (data) => {
        const isMe = data.from === myPlayer;
        const crit = data.damage > 30 ? ' (KRİTİK!)' : '';
        appendLog(\`\${isMe ? 'Sən' : 'Rəqib'} \${data.damage} zərər vurdu\${crit} — \${data.ms.toFixed(1)} ms\`);
      });

      socket.on('game_over', (data) => {
        const win = data.winner === myPlayer;
        document.getElementById('result').textContent = win ? 'QALİB oldun!' : 'MƏĞLUB oldun';
        document.getElementById('game-over').style.display = 'flex';
        document.getElementById('submit').disabled = true;
      });
    }

    function appendLog(msg) {
      const log = document.getElementById('log');
      const p = document.createElement('p');
      p.textContent = msg;
      log.appendChild(p);
      log.scrollTop = log.scrollHeight;
    }

    // Enter ilə də login
    passwordInput.onkeypress = e => { if (e.key === 'Enter') login(); };
    loginBtn.onclick = login;

    // Əgər əvvəlki sessiya varsa avto-giriş (isteğe bağlı)
    if (localStorage.getItem('duelCurrentUser')) {
      nicknameInput.value = localStorage.getItem('duelCurrentUser');
      passwordInput.focus();
    }
  </script>
</body>
</html>
`;

let queue = [];
let games = new Map();
let roomCounter = 0;

const challenges = [
  {
    description: 'n ədədinə qədər olan bütün sadə ədədlərin cəmini qaytaran funksiya yaz (n daxil).',
    testInput: 100,
    expected: 1060
  },
  {
    description: 'Verilmiş sətirdə ilk təkrarlanmayan simvolu qaytar, yoxdursa "" qaytar.',
    testInput: 'swiss',
    expected: 'w'
  }
];

function getRandomChallenge() {
  return challenges[Math.floor(Math.random() * challenges.length)];
}

app.get('/', (req, res) => {
  res.send(html);
});

io.on('connection', (socket) => {
  socket.on('join_queue', () => {
    queue.push(socket);
    if (queue.length >= 2) {
      const p1 = queue.shift();
      const p2 = queue.shift();
      const room = `room${roomCounter++}`;

      p1.join(room);
      p2.join(room);

      const ch = getRandomChallenge();

      games.set(room, {
        roomId: room,
        players: [p1.id, p2.id],
        hp: [100, 100],
        testInput: ch.testInput,
        expected: ch.expected
      });

      p1.emit('game_start', { description: ch.description, myPlayer: 0 });
      p2.emit('game_start', { description: ch.description, myPlayer: 1 });
      io.to(room).emit('update_hp', { hp1: 100, hp2: 100 });
    }
  });

  socket.on('code_submit', (code) => {
    for (const r of socket.rooms) {
      if (r !== socket.id && r.startsWith('room')) {
        const game = games.get(r);
        if (!game) return;

        const idx = game.players.indexOf(socket.id);
        if (idx === -1) return;

        let ms, correct = false, errMsg;

        try {
          const fn = new Function('input', code);
          const start = performance.now();
          const out = fn(game.testInput);
          ms = performance.now() - start;

          if (out === game.expected) {
            correct = true;
          } else {
            errMsg = 'Yanlış cavab';
          }
        } catch (e) {
          errMsg = e.message;
        }

        if (errMsg) {
          socket.emit('submission_error', { message: errMsg });
          return;
        }
        if (!correct) {
          socket.emit('incorrect_output');
          return;
        }

        const damage = Math.max(10, Math.min(40, Math.floor(1200 / ms)));
        const opp = 1 - idx;
        game.hp[opp] = Math.max(0, game.hp[opp] - damage);

        io.to(r).emit('damage_dealt', { from: idx, damage, ms });
        io.to(r).emit('update_hp', { hp1: game.hp[0], hp2: game.hp[1] });

        if (game.hp[opp] <= 0) {
          io.to(r).emit('game_over', { winner: idx });
          games.delete(r);
        }
      }
    }
  });
});

server.listen(3000, () => {
  console.log('Server → http://localhost:3000');
});
// salam