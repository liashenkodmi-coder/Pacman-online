const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('path');
const net = require('net');

let win;
let server;
let socket;
const PORT = 45678;

function createWindow() {
  win = new BrowserWindow({
    width: 560,
    height: 680,
    minWidth: 500,
    minHeight: 620,
    backgroundColor: '#101426',
    title: 'Пакмен',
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

  win.loadFile(
    path.join(__dirname, 'game', 'index.html')
  );

  // Временно показываем ошибки при запуске.
  win.webContents.openDevTools({ mode: 'detach' });

  win.webContents.on(
    'did-fail-load',
    (event, code, description) => {
      console.error('Ошибка загрузки:', description);
    }
  );
}

function sendToGame(channel, data) {
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, data);
  }
}

function setupSocket(connection) {
  socket = connection;
  socket.setEncoding('utf8');

  let buffer = '';

  socket.on('data', data => {
    buffer += data;

    const messages = buffer.split('\n');
    buffer = messages.pop();

    for (const message of messages) {
      try {
        sendToGame(
          'lan-data',
          JSON.parse(message)
        );
      } catch (error) {
        console.error(error);
      }
    }
  });

  socket.on('close', () => {
    sendToGame('lan-status', 'Игрок отключился');
    socket = null;
  });

  socket.on('error', error => {
    sendToGame('lan-status', error.message);
  });

  sendToGame('lan-status', 'Подключено!');
}

ipcMain.handle('lan-host', async () => {
  try {
    server = net.createServer(connection => {
      if (socket) {
        connection.destroy();
        return;
      }

      setupSocket(connection);
    });

    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(PORT, '0.0.0.0', resolve);
    });

    return {
      success: true,
      port: PORT
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('lan-join', async (event, address) => {
  try {
    const connection = net.createConnection({
      host: address,
      port: PORT
    });

    await new Promise((resolve, reject) => {
      connection.once('connect', resolve);
      connection.once('error', reject);
    });

    setupSocket(connection);

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.on('lan-send', (event, data) => {
  if (socket && !socket.destroyed) {
    socket.write(JSON.stringify(data) + '\n');
  }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (socket) socket.destroy();
  if (server) server.close();

  if (process.platform !== 'darwin') {
    app.quit();
  }
});
