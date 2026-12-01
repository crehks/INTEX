// Entry point. Elastic Beanstalk's Node platform runs `npm start`, which runs this
// file, and sets PORT itself (the nginx proxy forwards to it).
const config = require('./src/config');
const app = require('./src/app');

app.listen(config.port, () => {
  console.log(`[server] SR&C site listening on port ${config.port} (${config.env}, stubs ${config.useStubs ? 'on' : 'off'})`);
});
