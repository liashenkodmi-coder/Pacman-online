const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('path');
const net = require('net');
const os = require('os');

let win;
let server = null;
let socket = null;
const PORT = 45678;

function createWindow() {
  win = new BrowserWindow({
    width: 560,
    height: 680,
    minWidth: 500,
    minHeight: 620,
    backgroundColor: '#101426',
    title: 'Пэкмен',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: true
    }
  });

  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'game', 'index.html'));
  win.webContents.openDevTools();
}

function sendToGame(data) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('lan-event', data);
  }
}

function writeMessage(connection, type, data) {
  if (connection && !connection.destroyed) {
    connection.write(JSON.stringify({ type, data }) + '\n');
  }
}

function setupSocket(connection, hostSide) {
  socket = connection;
  connection.setEncoding('utf8');
  let buffer = '';

  connection.on('data', chunk => {
    buffer += chunk;
    const messages = buffer.split('\n');
    buffer = messages.pop();

    for (const message of messages) {
      try {
        const { type, data } = JSON.parse(message);

        if (hostSide && (type === 'direction' || type === 'color')) {
          sendToGame({
            type,
            data: {
              id: 1,
              [type === 'direction' ? 'dir' : 'color']: data
            }
          });
        } else {
          sendToGame({ type, data });
        }
      } catch (error) {
        console.error(error);
      }
    }
  });

  connection.on('close', () => {
    if (socket !== connection) return;
    socket = null;

    sendToGame(hostSide
      ? { type: 'peer-leave', data: 1 }
      : { type: 'disconnected' }
    );
  });

  connection.on('error', error => {
    console.error(error.message);
  });
}

function stopNetwork() {
  const oldSocket = socket;
  const oldServer = server;
  socket = null;
  server = null;

  if (oldSocket) oldSocket.destroy();
  if (oldServer) oldServer.close();
}

ipcMain.handle('lan-stop', () => {
  stopNetwork();
});

ipcMain.handle('lan-host', async () => {
  stopNetwork();

  server = net.createServer(connection => {
    if (socket) {
      writeMessage(connection, 'full');
      connection.end();
      return;
    }

    setupSocket(connection, true);
    writeMessage(connection, 'welcome', 1);
    sendToGame({ type: 'peer-join', data: 1 });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '0.0.0.0', resolve);
  });

  server.on('error', error => console.error(error.message));

  return Object.values(os.networkInterfaces())
    .flat()
    .filter(item => item.family === 'IPv4' && !item.internal)
    .map(item => item.address);
});

ipcMain.handle('lan-join', async (event, address) => {
  stopNetwork();

  const connection = net.createConnection({
    host: address,
    port: PORT
  });

  await new Promise((resolve, reject) => {
    connection.once('connect', resolve);
    connection.once('error', reject);
  });

  setupSocket(connection, false);
});

ipcMain.on('lan-send', (event, { type, data }) => {
  writeMessage(socket, type, data);
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  stopNetwork();

  if (process.platform !== 'darwin') {
    app.quit();
  }
});
