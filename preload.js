const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lan', {
  create: () =>
    ipcRenderer.invoke('lan-host'),

  join: address =>
    ipcRenderer.invoke('lan-join', address),

  stop: () =>
    ipcRenderer.invoke('lan-stop'),

  lock: () => {},

  send: message =>
    ipcRenderer.send('lan-send', message),

  onEvent: callback => {
    ipcRenderer.on('lan-event', (event, data) => {
      callback(data);
    });
  }
});
