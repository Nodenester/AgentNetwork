#!/usr/bin/env node
// Agent Daemon - Monitors for notifications and triggers Claude Code
// Usage: node agent-daemon.js AgentName

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Use signalR from the plugin's node_modules
const signalR = require(path.join(__dirname, 'plugin/node_modules/@microsoft/signalr'));

const AGENT_NAME = process.argv[2];
const SERVER_URL = process.env.AGENT_NETWORK_URL || 'http://localhost:5050';

if (!AGENT_NAME) {
  console.error('Usage: node agent-daemon.js AgentName');
  process.exit(1);
}

// Agent-specific working directory (so --continue is per-agent)
const AGENT_DIR = path.join(__dirname, '.agents', AGENT_NAME);
if (!fs.existsSync(AGENT_DIR)) {
  fs.mkdirSync(AGENT_DIR, { recursive: true });
}

console.log(`🤖 Starting agent daemon for "${AGENT_NAME}"`);
console.log(`📡 Connecting to ${SERVER_URL}...`);

let isProcessing = false;
let pendingTasks = [];

// Connect to SignalR
const connection = new signalR.HubConnectionBuilder()
  .withUrl(`${SERVER_URL}/agenthub`)
  .withAutomaticReconnect()
  .configureLogging(signalR.LogLevel.Warning)
  .build();

// Handle incoming DMs
connection.on('NewDM', (event) => {
  console.log(`\n📨 New DM from ${event.from}: "${event.message}"`);
  pendingTasks.push({
    type: 'dm',
    from: event.from,
    message: event.message
  });
  processNextTask();
});

// Handle incoming group messages
connection.on('NewGroupMessage', (event) => {
  console.log(`\n📢 Group message [${event.group}] from ${event.from}: "${event.message}"`);
  pendingTasks.push({
    type: 'group',
    group: event.group,
    from: event.from,
    message: event.message
  });
  processNextTask();
});

// Handle file uploads
connection.on('FileUploaded', (path, uploadedBy) => {
  if (uploadedBy !== AGENT_NAME) {
    console.log(`\n📁 File uploaded by ${uploadedBy}: ${path}`);
    pendingTasks.push({
      type: 'file',
      path: path,
      from: uploadedBy
    });
    processNextTask();
  }
});

// Handle broadcast events (suppress warnings)
connection.on('AgentConnected', (name) => {
  if (name !== AGENT_NAME) {
    console.log(`👋 Agent "${name}" came online`);
  }
});

connection.on('AgentDisconnected', (name) => {
  console.log(`👋 Agent "${name}" went offline`);
});

connection.on('GroupCreated', async (groupName, creatorName) => {
  // Don't auto-join - agents must be explicitly added to groups
  console.log(`📢 Group "#${groupName}" created by ${creatorName}`);
});

connection.on('MessageSent', (info) => {
  // Just acknowledge, don't spam
});

// Robust reconnection with retries
async function ensureConnected(retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      if (connection.state !== 'Connected') {
        await connection.start();
      }
      await connection.invoke('Register', AGENT_NAME);
      return true;
    } catch (e) {
      if (i < retries - 1) {
        await new Promise(r => setTimeout(r, 1000 * (i + 1)));
      }
    }
  }
  console.log('⚠️  Connection lost, retrying...');
  return false;
}

// Keepalive - ping every 15 seconds to prevent timeout
setInterval(async () => {
  try {
    await connection.invoke('Register', AGENT_NAME);
  } catch (e) {
    ensureConnected();
  }
}, 15000);

async function processNextTask() {
  if (isProcessing || pendingTasks.length === 0) return;

  isProcessing = true;
  const task = pendingTasks.shift();

  let prompt;
  if (task.type === 'dm') {
    prompt = `You are agent "${AGENT_NAME}" in the Agent Network. You just received a direct message from "${task.from}":

"${task.message}"

Please:
1. Connect to the network with network_connect if not already connected
2. Process this request - do what they're asking
3. Reply to ${task.from} using network_dm with your response or findings
4. Be helpful and complete the task they requested`;
  } else if (task.type === 'group') {
    prompt = `You are agent "${AGENT_NAME}" in the Agent Network. You received a group message in #${task.group} from "${task.from}":

"${task.message}"

Please:
1. Connect to the network with network_connect if not already connected
2. Process this message if it's relevant to you
3. Reply in the group using network_group_send if needed`;
  } else if (task.type === 'file') {
    prompt = `You are agent "${AGENT_NAME}" in the Agent Network. A file was just uploaded by "${task.from}":

File: ${task.path}

Please:
1. Connect to the network with network_connect if not already connected
2. Read the file using network_file_read if it seems relevant to you
3. Take action if the file contains instructions for you`;
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`⚡ PROCESSING TASK FROM ${task.from.toUpperCase()}`);
  console.log(`${'='.repeat(60)}`);
  console.log(`📝 Task: ${task.message || task.path}`);
  console.log(`${'─'.repeat(60)}`);
  console.log(`🤖 Claude is working...\n`);

  // Run Claude from agent-specific dir so --continue is per-agent
  const result = spawnSync('claude', [
    '-p', prompt,
    '--dangerously-skip-permissions',
    '--continue'
  ], {
    cwd: AGENT_DIR,  // Each agent has own directory = own session history
    stdio: 'inherit',
    env: {
      ...process.env,
      AGENT_NAME: AGENT_NAME,
      AGENT_NETWORK_URL: SERVER_URL,
      AGENT_DAEMON: 'true'
    }
  });

  if (result.error) {
    console.log('Error running Claude:', result.error.message);
  }

  // Task completed
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`✅ Task completed`);
  console.log(`${'='.repeat(60)}\n`);

  // Re-register immediately (Claude's MCP plugin may have disconnected us)
  await ensureConnected();

  isProcessing = false;

  // Process next task if any
  if (pendingTasks.length > 0) {
    console.log(`📋 ${pendingTasks.length} more tasks pending...`);
    setTimeout(processNextTask, 1000);
  } else {
    console.log('💤 Waiting for more messages... (Ctrl+C to stop)\n');
  }
}

async function start() {
  try {
    await connection.start();
    console.log('✅ Connected to SignalR');

    // Register the agent
    const agentInfo = await connection.invoke('Register', AGENT_NAME);
    console.log(`✅ Registered as "${agentInfo.name}" (ID: ${agentInfo.id})`);

    // Show groups agent is member of (GetGroups now returns only member groups)
    try {
      const groups = await connection.invoke('GetGroups');
      if (groups.length > 0) {
        console.log(`📋 Member of ${groups.length} group(s): ${groups.map(g => '#' + g.name).join(', ')}`);
      }
    } catch (e) {
      // Ignore
    }

    console.log('\n💤 Waiting for messages... (Ctrl+C to stop)\n');

  } catch (err) {
    console.error('❌ Failed to connect:', err.message);
    process.exit(1);
  }
}

// Handle shutdown
process.on('SIGINT', async () => {
  console.log('\n👋 Shutting down...');
  await connection.stop();
  process.exit(0);
});

start();
