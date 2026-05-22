import { config, validateConfig } from './config.js';
import { SpikeTaskRunner } from './spikeTaskRunner.js';
import { createSpikeWebServer } from './spikeWebServer.js';

validateConfig();

const port = Number(process.env.PORT || 3000);
const runner = new SpikeTaskRunner({ config });
const server = createSpikeWebServer({
  accountTemplatePath: config.accountTemplatePath,
  runner,
});

server.listen(port, '0.0.0.0', () => {
  const address = server.address();
  const resolvedPort = typeof address === 'object' && address ? address.port : port;
  console.log(`百度营销 Spike 页面已启动：http://127.0.0.1:${resolvedPort}`);
});
