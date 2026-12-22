// The only bridge between the pages and the app. Everything here is handled in main.js under the same name.
const { contextBridge, ipcRenderer: ipc } = require('electron');
const api = {};
for (const name of ['state', 'set', 'setKey', 'pause', 'mics', 'copy', 'remove', 'retry']) api[name] = (...args) => ipc.invoke(name, ...args);
for (const event of ['state', 'phase']) api['on' + event[0].toUpperCase() + event.slice(1)] = fn => { ipc.on(event, (_, ...args) => fn(...args)); };

// Your voice moves the page: --level from 0 to 1, eased, and --turn in degrees. Stepping with the microphone, about 30 times a
// second, costs far less than CSS transitions, which redraw at the full rate of the screen.
let level = 0, turn = 0;
ipc.on('level', (_, now) => {
  level += (now - level) * .6; turn += 2.5;
  document.documentElement.style.setProperty('--level', level.toFixed(3));
  document.documentElement.style.setProperty('--turn', turn + 'deg');
});
ipc.on('phase', (_, phase) => { if (phase !== 'rec' && phase !== 'locked') document.documentElement.style.setProperty('--level', level = 0); });
contextBridge.exposeInMainWorld('pudding', api);
