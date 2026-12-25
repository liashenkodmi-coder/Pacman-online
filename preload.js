const { contextBridge, ipcRenderer } =
  require('electron');

contextBridge.exposeInMainWorld('lan', {
  host: () =>
    ipcRenderer.invoke('lan-host'),

  join: address =>
    ipcRenderer.invoke('lan-join', address),

  send: data =>
    ipcRenderer.send('lan-send', data),

  onData: callback =>
    ipcRenderer.on(
      'lan-data',
      (event, data) => callback(data)
    ),

  onStatus: callback =>
    ipcRenderer.on(
      'lan-status',
      (event, status) => callback(status)
    )
});
