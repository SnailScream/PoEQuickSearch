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
  setUiLanguage: (language) => ipcRenderer.invoke('settings:setUiLanguage', language),
  setPriceUiLanguage: (language) => ipcRenderer.invoke('settings:setPriceUiLanguage', language),
  center: () => ipcRenderer.invoke('window:center'),
  resetWindowPositions: () => ipcRenderer.invoke('window:resetPositions'),
  captureStart: () => ipcRenderer.invoke('settings:captureStart'),
  captureCancel: () => ipcRenderer.invoke('settings:captureCancel'),
  priceLeagues: () => ipcRenderer.invoke('price:leagues'),
  priceSearch: (payload) => ipcRenderer.invoke('price:search', payload),
  priceOpenTrade: (payload) => ipcRenderer.invoke('price:openTrade', payload),
  priceSetPinned: (pinned) => ipcRenderer.invoke('price:setPinned', pinned),
  priceResize: (height) => ipcRenderer.invoke('price:resize', height),
  priceHide: () => ipcRenderer.send('price:hide'),
  onPriceItem: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('price:item', listener);
    return () => ipcRenderer.removeListener('price:item', listener);
  },
  onPriceError: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('price:error', listener);
    return () => ipcRenderer.removeListener('price:error', listener);
  },
  onPriceSettings: (callback) => {
    const listener = (_event, settings) => callback(settings);
    ipcRenderer.on('price:settings', listener);
    return () => ipcRenderer.removeListener('price:settings', listener);
  },
  onHidden: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('window:hidden', listener);
    return () => ipcRenderer.removeListener('window:hidden', listener);
  },
});
