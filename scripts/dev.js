'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.join(__dirname, '..');
const nodeDir = path.dirname(process.execPath);
const npmCli = path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js');
const electronCli = path.join(root, 'node_modules', 'electron', 'cli.js');
const devUrl = 'http://127.0.0.1:5173';
const childEnv = {
  ...process.env,
  PATH: `${nodeDir}${path.delimiter}${process.env.PATH ?? ''}`,
};

async function waitForServer(url, attempts = 80) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // server is not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Vite server did not start at ${url}`);
}

async function main() {
  const vite = spawn(process.execPath, [npmCli, 'run', 'vite'], {
    cwd: root,
    stdio: 'inherit',
    env: childEnv,
  });

  const shutdown = (code = 0) => {
    vite.kill();
    process.exit(code);
  };

  vite.on('exit', (code) => {
    if (code !== 0) shutdown(code ?? 1);
  });

  try {
    await waitForServer(devUrl);
  } catch (error) {
    console.error(error.message);
    shutdown(1);
    return;
  }

  const electron = spawn(process.execPath, [electronCli, '--remote-debugging-port=9222', root], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...childEnv,
      VITE_DEV_SERVER_URL: devUrl,
    },
  });

  electron.on('exit', (code) => shutdown(code ?? 0));
}

main();
