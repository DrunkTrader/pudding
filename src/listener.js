// Owns the PowerShell process (native/listener.ps1) that watches the talk key, records the mic and pastes.
// Protocol, one line each way:
//   it says    ready | down | locked | saved | level <0-1> | warn <text> | ok <base64> | err <text>
//   we ask     paste <base64> | enter | copy | mics        (answered in order with ok or err)
const cp = require('child_process'), path = require('path');
const SCRIPT = path.join(__dirname, 'native', 'listener.ps1').replace('app.asar', 'app.asar.unpacked');
const encode = s => Buffer.from(s, 'utf8').toString('base64'), decode = s => Buffer.from(s, 'base64').toString('utf8');

module.exports = ({ wav, onEvent }) => {
  let proc = null, waiting = [];

  function stop() { const p = proc; proc = null; p?.kill(); for (const w of waiting.splice(0)) w.reject(new Error('The key listener stopped.')); }

  function start(options) {
    stop();
    const born = Date.now();
    const p = proc = cp.spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT,
      '-Keys', options.keys.join(','), '-Out', wav, '-Mic', options.mic || 'default', '-Parent', process.pid], { windowsHide: true });
    let buffer = '';
    p.stdout.setEncoding('utf8').on('data', chunk => {
      const lines = (buffer + chunk).split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) {
        const [, word, rest] = /^(\S*) ?(.*)$/.exec(line);
        if (word === 'ok') waiting.shift()?.resolve(decode(rest));
        else if (word === 'err') waiting.shift()?.reject(new Error(rest));
        else if (word) onEvent(word, rest);
      }
    });
    p.stderr.setEncoding('utf8').on('data', text => console.error('listener:', text.trim()));
    p.stdin.on('error', () => {}); // the exit handler deals with a dead process
    p.on('error', () => p.emit('exit'));
    p.on('exit', () => {
      if (proc !== p) return; // we stopped it on purpose
      stop();
      // One that ran for a while just needs restarting. One that dies at once would only loop.
      if (Date.now() - born > 10000) start(options); else onEvent('dead');
    });
  }

  const ask = line => new Promise((resolve, reject) => {
    if (!proc) return reject(new Error('The key listener is not running.'));
    waiting.push({ resolve, reject });
    proc.stdin.write(line + '\n');
  });

  return {
    start, stop,
    mics: async () => (await ask('mics')).split('\n').filter(Boolean),
    selection: () => ask('copy').catch(() => ''),
    async paste(text, enter) { if (text) await ask('paste ' + encode(text)); if (enter) await ask('enter'); }
  };
};
