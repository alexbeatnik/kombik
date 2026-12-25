const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  askMicrophone: () => ipcRenderer.invoke('microphone:ask'),
  openMicrophoneSettings: () => ipcRenderer.invoke('microphone:settings'),
  openPage: (name) => ipcRenderer.invoke('page:open', name),
  onRecordKey: (work) => ipcRenderer.on('menu:record', () => work()),
  recordings: {
    // track — тека трека, коли пишемо лінію; без неї — звичайний запис.
    start: (sound, rate, track) => ipcRenderer.invoke('recording:start', sound, rate, track),
    piece: (samples) => ipcRenderer.send('recording:piece', samples),
    stop: () => ipcRenderer.invoke('recording:stop'),
    list: () => ipcRenderer.invoke('recording:list'),
    peaks: (name, count) => ipcRenderer.invoke('recording:peaks', name, count),
    trim: (name, from, to) => ipcRenderer.invoke('recording:trim', name, from, to),
    reveal: (name, track) => ipcRenderer.invoke('recording:reveal', name, track),
    trash: (name, track) => ipcRenderer.invoke('recording:trash', name, track),
    trashTrack: (track) => ipcRenderer.invoke('track:trash', track),
    drag: (name) => ipcRenderer.send('recording:drag', name),
    onFailed: (work) => ipcRenderer.on('recording:failed', (_event, info) => work(info)),
  },
});
