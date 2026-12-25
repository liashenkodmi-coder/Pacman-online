const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const N = 15;
const S = 28;

let level = 1;
let lives = 3;
let score = 0;
let grid = [];
let player;
let ghosts = [];
let exit;
let checkpoint;
let checkpointActive = false;
let poweredUntil = 0;
let finished = false;
let frame = 0;
let message = "";

const directions = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0]
};

function startLevel() {
  lives = 3;
  grid = Array.from(
    {length: N},
    () => Array(N).fill(1)
  );

  let edges = [];

  for (let y = 1; y < N - 1; y += 2) {
    for (let x = 1; x < N - 1; x += 2) {
      grid[y][x] = 0;

      if (x + 2 < N - 1)
        edges.push([x, y, x + 2, y]);

      if (y + 2 < N - 1)
        edges.push([x, y, x, y + 2]);
    }
  }

  let parent = Array.from(
    {length: N * N},
    (_, i) => i
  );

  function find(a) {
    if (parent[a] !== a)
      parent[a] = find(parent[a]);
    return parent[a];
  }

  let seed = level * 12345;

  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }

  for (let i = edges.length - 1; i > 0; i--) {
    let j = Math.floor(random() * (i + 1));
    [edges[i], edges[j]] = [edges[j], edges[i]];
  }

  for (const [x1, y1, x2, y2] of edges) {
    let a = find(y1 * N + x1);
    let b = find(y2 * N + x2);

    if (a !== b) {
      parent[a] = b;
      grid[(y1 + y2) / 2][(x1 + x2) / 2] = 0;
    }
  }

  // Создаём дополнительные проходы
  // для свободного движения привидений.
  for (let y = 2; y < N - 2; y++) {
    for (let x = 2; x < N - 2; x++) {
      if (grid[y][x] === 1 &&
          random() < 0.18) {
        grid[y][x] = 0;
      }
    }
  }

  grid[1][1] = 2;
  grid[1][13] = 3;
  grid[13][13] = 3;

  exit = {x: 1, y: 13};
  checkpoint = {x: 7, y: 7};

  grid[exit.y][exit.x] = 2;
  grid[checkpoint.y][checkpoint.x] = 2;

  checkpointActive = false;
  poweredUntil = 0;
  score = 0;
  finished = false;

  resetPositions();

  message = "Собери точки и найди выход!";
}

function resetPositions() {
  player = {
    x: checkpointActive ? checkpoint.x : 1,
    y: checkpointActive ? checkpoint.y : 1,
    dx: 0,
    dy: 0,
    angle: 0
  };

  ghosts = [
    {
      x: 13, y: 1,
      color: "#ff3030",
      px: -1, py: -1,
      visits: {}
    },
    {
      x: 13, y: 13,
      color: "#ff9ed8",
      px: -1, py: -1,
      visits: {}
    }
  ];
}

function canMove(x, y) {
  return x >= 0 &&
    y >= 0 &&
    x < N &&
    y < N &&
    grid[y][x] !== 1;
}

function onCheckpoint(x, y) {
  return x === checkpoint.x &&
    y === checkpoint.y;
}

function movePlayer() {
  if (finished) return;

  let nx = player.x + player.dx;
  let ny = player.y + player.dy;

  if (!canMove(nx, ny)) {
    player.dx = 0;
    player.dy = 0;
    return;
  }

  player.x = nx;
  player.y = ny;

  if (onCheckpoint(nx, ny)) {
    if (!checkpointActive) {
      checkpointActive = true;
      message = "Чекпоинт сохранён!";
    } else {
      message = "Ты в безопасной зоне!";
    }
  }

  if (grid[ny][nx] === 0) {
    grid[ny][nx] = 2;
    score++;
  }

  if (grid[ny][nx] === 3) {
    grid[ny][nx] = 2;
    poweredUntil = Date.now() + 20000;
    message = "Привидения не видят тебя!";
  }

  if (nx === exit.x && ny === exit.y) {
    if (!grid.flat().some(v => v === 0 || v === 3)) {
      if (level === 10) {
        finished = true;
        message = "ПОБЕДА! Все 10 уровней пройдены!";
      } else {
        level++;
        startLevel();
      }
    } else {
      message = "Сначала собери все точки!";
    }
  }

  checkGhosts();
}

function checkGhosts() {
  if (Date.now() < poweredUntil ||
      finished ||
      onCheckpoint(player.x, player.y)) {
    return;
  }

  if (ghosts.some(g =>
    g.x === player.x && g.y === player.y
  )) {
    lives--;

    if (lives <= 0) {
      finished = true;
      message = "Игра окончена!";
    } else {
      poweredUntil = 0;
      resetPositions();

      message = checkpointActive
        ? "Возвращение на чекпоинт!"
        : "Осталось жизней: " + lives;
    }
  }
}

function moveGhosts() {
  if (finished) return;

  for (const ghost of ghosts) {
    let options = [
      [1, 0], [-1, 0],
      [0, 1], [0, -1]
    ].filter(([dx, dy]) => {
      let nx = ghost.x + dx;
      let ny = ghost.y + dy;

      return canMove(nx, ny) &&
        !onCheckpoint(nx, ny);
    });

    if (!options.length) continue;

    // Не разворачиваемся без необходимости.
    let forward = options.filter(([dx, dy]) =>
      ghost.x + dx !== ghost.px ||
      ghost.y + dy !== ghost.py
    );

    if (forward.length) {
      options = forward;
    }

    // Выбираем наиболее редко посещаемые
    // клетки, чтобы исследовать лабиринт.
    let minVisits = Math.min(
      ...options.map(([dx, dy]) =>
        ghost.visits[
          (ghost.x + dx) + "," +
          (ghost.y + dy)
        ] || 0
      )
    );

    let best = options.filter(([dx, dy]) =>
      (ghost.visits[
        (ghost.x + dx) + "," +
        (ghost.y + dy)
      ] || 0) === minVisits
    );

    let [dx, dy] = best[
      Math.floor(Math.random() * best.length)
    ];

    ghost.px = ghost.x;
    ghost.py = ghost.y;

    ghost.x += dx;
    ghost.y += dy;

    let key = ghost.x + "," + ghost.y;

    ghost.visits[key] =
      (ghost.visits[key] || 0) + 1;
  }

  checkGhosts();
}

function drawCheckpoint() {
  let x = checkpoint.x * S + S / 2;
  let y = checkpoint.y * S + S / 2;

  ctx.fillStyle = checkpointActive
    ? "#00ffff"
    : "#176b99";

  ctx.beginPath();
  ctx.roundRect(x - 12, y - 12, 24, 24, 5);
  ctx.fill();

  ctx.strokeStyle = checkpointActive
    ? "#ffffff"
    : "#55dfff";

  ctx.lineWidth = 2;
  ctx.stroke();

  // Щит
  ctx.beginPath();
  ctx.moveTo(x, y - 8);
  ctx.lineTo(x + 7, y - 5);
  ctx.lineTo(x + 6, y + 3);
  ctx.lineTo(x, y + 8);
  ctx.lineTo(x - 6, y + 3);
  ctx.lineTo(x - 7, y - 5);
  ctx.closePath();

  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.strokeStyle = "#00a8ff";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawSpiral(ex, ey) {
  ctx.beginPath();

  for (let i = 0; i < 55; i++) {
    let a = i * 0.31;
    let r = i * 0.075;

    let px = ex + Math.cos(a) * r;
    let py = ey + Math.sin(a) * r;

    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }

  // Тёмная обводка для контраста.
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Яркая белая спираль.
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawGhost(g) {
  let x = g.x * S + S / 2;
  let y = g.y * S + S / 2;

  ctx.fillStyle = g.color;
  ctx.beginPath();
  ctx.arc(x, y, 10, Math.PI, 0);
  ctx.lineTo(x + 10, y + 10);
  ctx.lineTo(x + 5, y + 6);
  ctx.lineTo(x, y + 10);
  ctx.lineTo(x - 5, y + 6);
  ctx.lineTo(x - 10, y + 10);
  ctx.closePath();
  ctx.fill();

  for (let offset of [-5, 5]) {
    let ex = x + offset;
    let ey = y - 2;

    if (Date.now() < poweredUntil) {
      drawSpiral(ex, ey);
    } else {
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.ellipse(ex, ey, 3, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "blue";
      ctx.beginPath();
      ctx.arc(ex, ey, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function draw() {
  ctx.clearRect(0, 0, 420, 420);

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let px = x * S;
      let py = y * S;

      if (grid[y][x] === 1) {
        ctx.fillStyle = "#174fc4";
        ctx.fillRect(
          px + 1, py + 1,
          S - 2, S - 2
        );
      }

      if (grid[y][x] === 0 ||
          grid[y][x] === 3) {
        ctx.fillStyle = "#ffe9a0";
        ctx.beginPath();

        ctx.arc(
          px + S / 2,
          py + S / 2,
          grid[y][x] === 3 ? 7 : 3,
          0, Math.PI * 2
        );

        ctx.fill();
      }
    }
  }

  let open = !grid.flat().some(
    v => v === 0 || v === 3
  );

  ctx.fillStyle = open ? "#36ff82" : "#687080";

  ctx.fillRect(
    exit.x * S + 5,
    exit.y * S + 4,
    18, 20
  );

  drawCheckpoint();

  ghosts.forEach(drawGhost);

  let moving =
    player.dx !== 0 || player.dy !== 0;

  let mouth = moving
    ? 0.1 + Math.abs(
        Math.sin(frame * 0.25)
      ) * 0.45
    : 0.3;

  ctx.fillStyle = "#ffe600";
  ctx.beginPath();

  let px = player.x * S + S / 2;
  let py = player.y * S + S / 2;

  ctx.moveTo(px, py);

  ctx.arc(
    px, py, 11,
    player.angle + mouth,
    player.angle + Math.PI * 2 - mouth
  );

  ctx.closePath();
  ctx.fill();

  document.getElementById("lives").textContent =
   "💛".repeat(lives);

  let remaining = Math.ceil(
    Math.max(
      0, poweredUntil - Date.now()
    ) / 1000
  );

  document.getElementById("info").textContent =
    "Уровень: " + level + " / 10" +
    " | Собрано: " + score +
" | Осталось: " + grid.flat().filter(
  v => v === 0 || v === 3
).length +
    (remaining > 0
      ? " | Защита: " + remaining + " сек."
      : "");

  document.getElementById("message").textContent =
    message;

  frame++;

}

document.addEventListener("keydown", e => {
  const direction = directions[e.code];

  if (!gameActive || !direction) return;

  e.preventDefault();

  if (finished) return;

  let [dx, dy] = direction;

  player.dx = dx;
  player.dy = dy;
  player.angle = Math.atan2(dy, dx);
});

document.getElementById("restart").onclick = () => {
  level = 1;
  lives = 3;
  startLevel();
};


let gameActive = false;

function showScreen(id) {
  document.querySelectorAll(".screen").forEach(screen => {
    screen.classList.toggle("hidden", screen.id !== id);
  });
}

function startSinglePlayer() {
  level = 1;
  lives = 3;
  showScreen("gameScreen");
  startLevel();
  gameActive = true;
}

document.getElementById("singlePlayer").addEventListener("click", startSinglePlayer);

document.getElementById("networkGame").addEventListener("click", () => {
  gameActive = false;
  showScreen("networkMenu");
  document.getElementById("networkMessage").textContent = "";
});

document.getElementById("backToMain").addEventListener("click", () => {
  showScreen("mainMenu");
});

document.getElementById("backToMenu").addEventListener("click", () => {
  gameActive = false;
  showScreen("mainMenu");
});

document.getElementById("createRoom").addEventListener("click", () => {
  document.getElementById("networkMessage").textContent =
    "Сетевое подключение пока не добавлено.";
});

document.getElementById("joinRoom").addEventListener("click", () => {
  const address = document.getElementById("roomAddress").value.trim();
  document.getElementById("networkMessage").textContent = address
    ? "Сетевое подключение пока не добавлено."
    : "Сначала введи адрес комнаты.";
});

function gameLoop() {
  if (gameActive) draw();
  requestAnimationFrame(gameLoop);
}

setInterval(() => {
  if (gameActive) movePlayer();
}, 160);

setInterval(() => {
  if (gameActive) moveGhosts();
}, 350);

gameLoop();
