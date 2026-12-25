// Runs the bundled Tor client and talks to it over its local control port.
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

class Tor extends EventEmitter {
  constructor(vendorDir, dataDir) {
    super();
    this.vendor = vendorDir;
    this.data = dataDir;
    this.state = 'off'; // off | connecting | ready | error
    this.progress = 0;
    this.detail = '';
    this.port = 0;
    this.proc = null;
    this.retry = 0;
  }

  set(state, progress = this.progress, detail = '') {
    if (state !== this.state || progress !== this.progress) this.watch(state);
    Object.assign(this, { state, progress, detail });
    this.emit('change');
  }

  // A slow first relay can stall start-up. After 12 s without progress take
  // another one; after two stalls use a disguised route.
  watch(state) {
    clearTimeout(this.stall);
    if (state !== 'connecting') return;
    this.stall = setTimeout(() => {
      this.stalls = (this.stalls || 0) + 1;
      const w = this.wanted;
      this.restart({ ...w, via: this.stalls % 3 === 2 ? 'obfs4' : undefined });
    }, this.via ? 40000 : 12000);
  }

  // Ports are picked once, before anything loads, so the browser can point at
  // the SOCKS port immediately. Until Tor listens there, requests just fail.
  async prepare() {
    if (!this.port) { this.port = await freePort(); this.ctl = await freePort(); }
    return this.port;
  }

  async start({ country = '', bridges = 'none', via } = {}) {
    this.wanted = { country, bridges };
    this.via = via;
    if (bridges === 'none' && via) bridges = via;
    if (this.proc) return;
    await this.prepare();
    await fs.promises.mkdir(this.data, { recursive: true });
    const torDir = path.join(this.vendor, 'tor');
    const args = [
      '--ignore-missing-torrc', '-f', path.join(this.data, 'torrc-none'),
      '--SocksPort', `127.0.0.1:${this.port}`,
      '--ControlPort', `127.0.0.1:${this.ctl}`,
      '--CookieAuthentication', '1',
      '--CookieAuthFile', path.join(this.data, 'control_auth_cookie'),
      '--DataDirectory', this.data,
      '--GeoIPFile', path.join(this.vendor, 'data', 'geoip'),
      '--GeoIPv6File', path.join(this.vendor, 'data', 'geoip6'),
      '--ClientOnly', '1', '--MaxCircuitDirtiness', '1800', // keep one IP for half an hour
      '--AvoidDiskWrites', '1',
      '--DormantCanceledByStartup', '1',
      '--Log', 'notice stdout',
      '--__OwningControllerProcess', String(process.pid), // Tor exits if we crash
    ];
    if (country) args.push('--ExitNodes', `{${country}}`, '--StrictNodes', '1');
    if (bridges !== 'none') {
      const pt = JSON.parse(await fs.promises.readFile(path.join(torDir, 'pluggable_transports', 'pt_config.json'), 'utf8'));
      const lines = pt.bridges[bridges] || [];
      const names = bridges === 'snowflake' ? 'snowflake' : 'meek_lite,obfs4,webtunnel';
      args.push('--UseBridges', '1', '--ClientTransportPlugin', `${names} exec pluggable_transports\\lyrebird.exe`);
      lines.forEach((b, i) => args.push(i ? '+Bridge' : '--Bridge', b));
    }
    this.set('connecting', 1);
    const proc = this.proc = spawn(path.join(torDir, 'tor.exe'), args, { cwd: torDir, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let last = '';
    proc.stdout.on('data', (d) => {
      const text = String(d);
      const m = [...text.matchAll(/Bootstrapped (\d+)% \([^)]*\): ([^\r\n]+)/g)].pop();
      if (m) this.set(+m[1] === 100 ? 'ready' : 'connecting', +m[1], m[2]);
      if (+m?.[1] === 100) this.retry = this.stalls = 0;
      last = text.match(/\[(?:warn|err)\] ([^\r\n]+)/)?.[1] || last;
    });
    proc.on('error', (e) => this.set('error', 0, e.message));
    proc.on('exit', () => {
      if (this.proc !== proc) return; // stopped on purpose
      this.proc = null;
      this.set('error', 0, last || 'Tor stopped');
      const wait = Math.min(30000, 1500 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.start(this.wanted), wait);
    });
  }

  stop() {
    clearTimeout(this.timer); clearTimeout(this.stall);
    const p = this.proc;
    this.proc = null;
    if (p) p.kill();
    this.set('off', 0);
  }

  async restart(opts) {
    const p = this.proc;
    this.stop();
    if (p) await new Promise((r) => { p.once('exit', r); setTimeout(r, 3000); });
    await this.start(opts);
  }

  async command(...cmds) {
    const cookie = (await fs.promises.readFile(path.join(this.data, 'control_auth_cookie'))).toString('hex');
    return new Promise((resolve, reject) => {
      const s = net.connect(this.ctl, '127.0.0.1');
      let out = '';
      s.setTimeout(5000, () => s.destroy(new Error('Tor control timed out')));
      s.on('connect', () => s.write([`AUTHENTICATE ${cookie}`, ...cmds, 'QUIT', ''].join('\r\n')));
      s.on('data', (d) => { out += d; });
      s.on('error', reject);
      s.on('close', () => (/^[45]\d\d/m.test(out) ? reject(new Error(out.match(/^[45].*/m)[0])) : resolve(out)));
    });
  }

  newIdentity() { return this.command('SIGNAL NEWNYM'); }
}

module.exports = { Tor };
