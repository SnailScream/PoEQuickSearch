'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wikiApi', {
  search: (payload) => ipcRenderer.invoke('wiki:search', payload),
  detail: (payload) => ipcRenderer.invoke('wiki:detail', payload),
  craftSearch: (payload) => ipcRenderer.invoke('craft:search', payload),
  ninjaLeagues: (payload) => ipcRenderer.invoke('ninja:leagues', payload),
  ninjaOverview: (payload) => ipcRenderer.invoke('ninja:overview', payload),
  open: (url) => ipcRenderer.invoke('wiki:open', url),
  hide: () => ipcRenderer.send('window:hide'),
  resize: (height, width) => ipcRenderer.send('window:resize', { height, width }),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setHotkey: (accelerator) => ipcRenderer.invoke('settings:setHotkey', accelerator),
  setPinned: (pinned) => ipcRenderer.invoke('settings:setPinned', pinned),
  setAutoCenter: (enabled) => ipcRenderer.invoke('settings:setAutoCenter', enabled),
  setUiLanguage: (language) => ipcRenderer.invoke('settings:setUiLanguage', language),
  center: () => ipcRenderer.invoke('window:center'),
  captureStart: () => ipcRenderer.invoke('settings:captureStart'),
  captureCancel: () => ipcRenderer.invoke('settings:captureCancel'),
  onHidden: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('window:hidden', listener);
    return () => ipcRenderer.removeListener('window:hidden', listener);
  },
});
