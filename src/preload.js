// The only bridge between the pages and the app. Everything here is handled in main.js under the same name.
const { contextBridge, ipcRenderer: ipc } = require('electron');
const api = {};
for (const name of ['state', 'set', 'setKey', 'pause', 'mics', 'copy', 'remove']) api[name] = (...args) => ipc.invoke(name, ...args);
for (const event of ['state', 'phase', 'level']) api['on' + event[0].toUpperCase() + event.slice(1)] = fn => { ipc.on(event, (_, ...args) => fn(...args)); };
contextBridge.exposeInMainWorld('pudding', api);
