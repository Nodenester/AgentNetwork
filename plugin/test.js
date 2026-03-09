// Simple test for the MCP plugin
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const plugin = spawn('node', [join(__dirname, 'dist/index.js')], {
  env: {
    ...process.env,
    AGENT_NETWORK_URL: 'http://localhost:5050',
    AGENT_NAME: 'TestAgent'
  },
  stdio: ['pipe', 'pipe', 'pipe']
});

plugin.stderr.on('data', (data) => {
  console.log('STDERR:', data.toString());
});

plugin.stdout.on('data', (data) => {
  console.log('RESPONSE:', data.toString());
});

// Send initialize request
const initRequest = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' }
  }
};

console.log('Sending initialize...');
plugin.stdin.write(JSON.stringify(initRequest) + '\n');

// Wait a bit then send list_tools
setTimeout(() => {
  const listToolsRequest = {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {}
  };
  console.log('Sending tools/list...');
  plugin.stdin.write(JSON.stringify(listToolsRequest) + '\n');
}, 1000);

// Wait then call network_connect
setTimeout(() => {
  const connectRequest = {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: {
      name: 'network_connect',
      arguments: {}
    }
  };
  console.log('Sending network_connect...');
  plugin.stdin.write(JSON.stringify(connectRequest) + '\n');
}, 2000);

// Exit after 5 seconds
setTimeout(() => {
  console.log('Test complete, exiting...');
  plugin.kill();
  process.exit(0);
}, 5000);
