// Entry point: Elastic Beanstalk runs `npm start`, which runs this file; PORT is set by the platform.
const config = require('./src/config');
const app = require('./src/app');

app.listen(config.port, () => {
  console.log(`[server] SR&C site listening on port ${config.port} (${config.env}, stubs ${config.useStubs ? 'on' : 'off'})`);
});
