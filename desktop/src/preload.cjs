const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (cb) => {
  const fn = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('sketchslide', {
  platform: process.platform,
  initialFile: () => ipcRenderer.invoke('app:initial-file'),
  onOpenFile: on('app:open-file'),
  openDeck: () => ipcRenderer.invoke('deck:open'),
  saveDeck: (payload) => ipcRenderer.invoke('deck:save', payload),
  loadDraft: () => ipcRenderer.invoke('draft:load'),
  saveDraft: (text) => ipcRenderer.invoke('draft:save', text),
  pickImages: () => ipcRenderer.invoke('images:pick'),
  exportPptx: (payload) => ipcRenderer.invoke('export:pptx', payload),
  exportPdf: (payload) => ipcRenderer.invoke('export:pdf', payload),
  exportPng: (payload) => ipcRenderer.invoke('export:png', payload),
  reveal: (p) => ipcRenderer.invoke('file:reveal', p),
  present: {
    displays: () => ipcRenderer.invoke('present:displays'),
    start: (payload) => ipcRenderer.invoke('present:start', payload),
    get: () => ipcRenderer.invoke('present:get'),
    go: (i) => ipcRenderer.send('present:go', i),
    blank: (on) => ipcRenderer.send('present:blank', on),
    timer: (action) => ipcRenderer.send('present:timer', action),
    togglePresenter: () => ipcRenderer.send('present:toggle-presenter'),
    end: () => ipcRenderer.send('present:end'),
    onIndex: on('present:index'),
    onBlank: on('present:blank'),
    onTimer: on('present:timer'),
    onPresenterState: on('present:presenter-state'),
    onEnded: on('present:ended'),
  },
});
