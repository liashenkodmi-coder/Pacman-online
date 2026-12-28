const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const N = 15;
const S = 28;

let level = 1;
let lives = 3;
let score = 0;
let grid = [];
let player;
let networkPlayers = {};
let networkMode = false;
let isHost = false;
let myId = 0;
const colors = ["#ffe600","#ff3030","#42a5ff","#36d46b","#b66cff","#ff9c33"];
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
  player = {x:checkpointActive?checkpoint.x:1,y:checkpointActive?checkpoint.y:1,dx:0,dy:0,angle:0,color:"#ffe600",lives,alive:true};
  if (networkMode && isHost) {
    Object.values(networkPlayers).forEach(p=>{
      p.x=player.x;p.y=player.y;p.dx=0;p.dy=0;p.angle=0;
      if(p.alive) p.lives=3;
    });
  }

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
  if (networkMode && isHost) {
    for (const p of Object.values(networkPlayers)) {
      if (p.alive) {
        const saved = player;
        player = p;
        moveOnePlayer();
        player = networkPlayers[myId] || Object.values(networkPlayers)[0];
        if (finished || level !== networkLevelBefore) break;
      }
    }
    return;
  }
  moveOnePlayer();
}
let networkLevelBefore = 1;
function moveOnePlayer() {
  if (networkMode) networkLevelBefore = level;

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
  if (Date.now() < poweredUntil || finished) return;
  if (networkMode && isHost) {
    for (const p of Object.values(networkPlayers)) {
      if (!p.alive || onCheckpoint(p.x,p.y)) continue;
      if (ghosts.some(g=>g.x===p.x && g.y===p.y)) {
        p.lives--;
        p.dx=p.dy=0;
        if (p.lives<=0) p.alive=false;
        else {
          p.x=checkpointActive?checkpoint.x:1;
          p.y=checkpointActive?checkpoint.y:1;
        }
        message="Игрок потерял жизнь!";
      }
    }
    if (Object.values(networkPlayers).every(p=>!p.alive)) {
      finished=true; message="Игра окончена!";
    }
    return;
  }
  if (onCheckpoint(player.x,player.y)) return;
  if (ghosts.some(g=>g.x===player.x && g.y===player.y)) {
    lives--;
    if (lives<=0) {finished=true;message="Игра окончена!";}
    else {poweredUntil=0;resetPositions();message=checkpointActive?"Возвращение на чекпоинт!":"Осталось жизней: "+lives;}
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

  const drawn = networkMode ? Object.values(networkPlayers).filter(p=>p.alive) : [player];
  const occupied = {};
  drawn.forEach(p=>{
    const key=p.x+","+p.y;
    const index=occupied[key]||0;occupied[key]=index+1;
    const offset=index===0?0:index===1?5:-5;
    const moving=p.dx!==0||p.dy!==0;
    const mouth=moving?0.1+Math.abs(Math.sin(frame*.25))*.45:0.3;
    const px=p.x*S+S/2+offset, py=p.y*S+S/2+offset;
    ctx.fillStyle=p.color||"#ffe600";
    ctx.beginPath();ctx.moveTo(px,py);
    ctx.arc(px,py,11,p.angle+mouth,p.angle+Math.PI*2-mouth);
    ctx.closePath();ctx.fill();
  });
  const livesBox=document.getElementById("lives");
  livesBox.replaceChildren();
  if(networkMode){
    Object.values(networkPlayers).forEach(p=>{
      const row=document.createElement("div");
      row.style.color=p.color;row.textContent="♥ ".repeat(p.lives)+(p.alive?"":" — выбыл");
      livesBox.appendChild(row);
    });
  }else{livesBox.style.color="#ffe600";livesBox.textContent="♥ ".repeat(lives);}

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
  if(networkMode){
    if(isHost) setDirection(myId,[dx,dy]);
    else window.lan.send({type:"direction",data:[dx,dy]});
    return;
  }

  player.dx = dx;
  player.dy = dy;
  player.angle = Math.atan2(dy, dx);
});

document.getElementById("restart").onclick = () => {
  if(networkMode){if(!isHost)return;Object.values(networkPlayers).forEach(p=>{p.alive=true;p.lives=3;});}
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

function setDirection(id,dir){
  const p=networkPlayers[id];if(!p||!p.alive)return;
  p.dx=dir[0];p.dy=dir[1];p.angle=Math.atan2(dir[1],dir[0]);
}
function snapshot(){
  return {level,lives,score,grid,ghosts:ghosts.map(({visits,...g})=>g),exit,checkpoint,checkpointActive,poweredUntil,finished,message,players:networkPlayers};
}
function applyState(s){
  ({level,lives,score,grid,ghosts,exit,checkpoint,checkpointActive,poweredUntil,finished,message}=s);
  networkPlayers=s.players;
  player=networkPlayers[myId]||Object.values(networkPlayers)[0];
  gameActive=true;showScreen("gameScreen");
}
function lobbyUpdate(){
  if(!isHost)return;
  window.lan.send({type:"lobby",data:networkPlayers});
  renderLobby();
}
function renderLobby(){
  const choices=document.getElementById("colorChoices");
  choices.replaceChildren();
  colors.forEach(color=>{
    const b=document.createElement("button");
    b.style.background=color;
    b.title=color;
    b.disabled=Object.values(networkPlayers).some(p=>p.color===color&&p.id!==myId);
    if(networkPlayers[myId]?.color===color)b.classList.add("selected");
    b.onclick=()=>{
      if(isHost){if(!b.disabled){networkPlayers[myId].color=color;lobbyUpdate();}}
      else window.lan.send({type:"color",data:color});
    };
    choices.appendChild(b);
  });
  document.getElementById("lobbyPlayers").textContent=Object.values(networkPlayers).map(p=>"Игрок "+(p.id+1)+(p.id===myId?" (ты)":"")).join(" • ");
  document.getElementById("startNetwork").classList.toggle("hidden",!isHost);
  document.getElementById("lobbyMessage").textContent="Выберите цвет. Игроков: "+Object.keys(networkPlayers).length+"/2";
}
function addPlayer(id){
  const color=colors.find(c=>!Object.values(networkPlayers).some(p=>p.color===c));
  networkPlayers[id]={id,color,lives:3,alive:true,x:1,y:1,dx:0,dy:0,angle:0};
}
async function leaveNetwork(){
  networkMode=false;isHost=false;gameActive=false;networkPlayers={};
  await window.lan.stop();
}
document.getElementById("singlePlayer").onclick=async()=>{
  await leaveNetwork();document.getElementById("restart").style.display="";
  startSinglePlayer();
};
document.getElementById("networkGame").onclick=async()=>{
  await leaveNetwork();showScreen("networkMenu");
  document.getElementById("networkMessage").textContent="";
};
document.getElementById("backToMain").onclick=()=>showScreen("mainMenu");
document.getElementById("backToMenu").onclick=async()=>{await leaveNetwork();showScreen("mainMenu");};
document.getElementById("leaveLobby")?.addEventListener("click", async () => {
  await leaveNetwork();
  showScreen("networkMenu");
});
document.getElementById("createRoom").onclick=async()=>{
  try{
    await leaveNetwork();isHost=true;networkMode=true;myId=0;addPlayer(0);
    const addresses=await window.lan.create();
    document.getElementById("lobbyAddress").textContent="Адрес комнаты: "+(addresses.join(" или ")||"Нет адреса сети");
    showScreen("lobbyScreen");renderLobby();
  }catch(e){await leaveNetwork();document.getElementById("networkMessage").textContent="Не удалось создать комнату. Возможно, порт уже занят.";}
};
document.getElementById("joinRoom").onclick=async()=>{
  const address=document.getElementById("roomAddress").value.trim();
  if(!address){document.getElementById("networkMessage").textContent="Сначала введи адрес комнаты.";return;}
  try{
    await leaveNetwork();networkMode=true;
    await window.lan.join(address);
    document.getElementById("lobbyAddress").textContent="Подключено к "+address;
    showScreen("lobbyScreen");
  }catch(e){await leaveNetwork();document.getElementById("networkMessage").textContent="Не удалось подключиться. Проверь адрес и общую сеть.";}
};
document.getElementById("startNetwork").onclick=()=>{
  if(!isHost)return;
  window.lan.lock();
  level=1;Object.values(networkPlayers).forEach(p=>{p.alive=true;p.lives=3;});
  startLevel();gameActive=true;showScreen("gameScreen");
  document.getElementById("restart").style.display="";
  window.lan.send({type:"state",data:snapshot()});
};
window.lan.onEvent(({type,data})=>{
  if(type==="welcome")myId=data;
  if(type==="peer-join"&&isHost){
    if(gameActive){lobbyUpdate();return;}
    addPlayer(data);lobbyUpdate();
  }
  if(type==="peer-leave"&&isHost){delete networkPlayers[data];lobbyUpdate();}
  if(type==="direction"&&isHost)setDirection(data.id,data.dir);
  if(type==="color"&&isHost&&!gameActive&&networkPlayers[data.id]&&!Object.values(networkPlayers).some(p=>p.id!==data.id&&p.color===data.color)){
    networkPlayers[data.id].color=data.color;lobbyUpdate();
  }
  if(type==="lobby"&&!isHost){networkPlayers=data;renderLobby();}
  if(type==="state"&&!isHost){document.getElementById("restart").style.display="none";applyState(data);}
  if(type==="disconnected"||type==="full"){
    leaveNetwork().then(()=>{showScreen("networkMenu");document.getElementById("networkMessage").textContent=type==="full"?"Комната заполнена.":"Соединение с комнатой потеряно.";});
  }
});

function gameLoop() {
  if (gameActive) draw();
  requestAnimationFrame(gameLoop);
}

setInterval(() => {
  if (gameActive && (!networkMode || isHost)) movePlayer();
}, 160);

setInterval(() => {
  if (gameActive && (!networkMode || isHost)) moveGhosts();
}, 350);

gameLoop();

setInterval(()=>{if(networkMode&&isHost&&gameActive)window.lan.send({type:"state",data:snapshot()});},100);
