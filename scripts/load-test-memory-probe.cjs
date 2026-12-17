// Loaded only into the isolated test server by load-test-erp4.mjs.
const { monitorEventLoopDelay } = require('node:perf_hooks');
if (!process.send) throw new Error('Memory probe requires an IPC parent.');
const lag = monitorEventLoopDelay({ resolution: 20 });
lag.enable();
function sample() {
  const memory = process.memoryUsage();
  const cpu = process.cpuUsage();
  if (process.connected) process.send({
    type: 'erp4-load-sample', rss: memory.rss, heapUsed: memory.heapUsed,
    external: memory.external, cpuMicros: cpu.user + cpu.system,
    eventLoopP99Ms: Number(lag.percentile(99) / 1e6),
  });
}
process.on('message', message => { if (message === 'erp4-sample') sample(); });
setInterval(sample, 250).unref();
