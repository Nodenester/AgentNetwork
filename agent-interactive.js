#!/usr/bin/env node
// Interactive Agent - Beautiful CLI with colors and animations
// Usage: node agent-interactive.js AgentName

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const signalR = require(path.join(__dirname, 'plugin/node_modules/@microsoft/signalr'));

const AGENT_NAME = process.argv[2];
const SERVER_URL = process.env.AGENT_NETWORK_URL || 'http://localhost:5050';

if (!AGENT_NAME) {
  console.error('Usage: node agent-interactive.js AgentName');
  process.exit(1);
}

// Agent-specific working directory (so --continue is per-agent)
const AGENT_DIR = path.join(__dirname, '.agents', AGENT_NAME);
if (!fs.existsSync(AGENT_DIR)) {
  fs.mkdirSync(AGENT_DIR, { recursive: true });
}

// ═══════════════════════════════════════════════════════════════
// ANSI Color codes for beautiful output
// ═══════════════════════════════════════════════════════════════
const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  italic: '\x1b[3m',

  // Colors
  black: '\x1b[30m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',

  // Bright colors
  brightRed: '\x1b[91m',
  brightGreen: '\x1b[92m',
  brightYellow: '\x1b[93m',
  brightBlue: '\x1b[94m',
  brightMagenta: '\x1b[95m',
  brightCyan: '\x1b[96m',
  brightWhite: '\x1b[97m',

  // Background
  bgBlue: '\x1b[44m',
  bgMagenta: '\x1b[45m',
  bgCyan: '\x1b[46m',
  bgGray: '\x1b[100m',
};

// Box drawing characters
const box = {
  tl: '╭', tr: '╮', bl: '╰', br: '╯',
  h: '─', v: '│',
  ltee: '├', rtee: '┤',
};

let pendingTasks = [];
let isProcessing = false;
let spinnerInterval = null;

// ═══════════════════════════════════════════════════════════════
// Loading Spinner
// ═══════════════════════════════════════════════════════════════
const spinnerFrames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
let spinnerIndex = 0;

function startSpinner(message = 'Thinking') {
  spinnerIndex = 0;
  process.stdout.write('\n');
  spinnerInterval = setInterval(() => {
    const frame = spinnerFrames[spinnerIndex % spinnerFrames.length];
    process.stdout.write(`\r  ${c.cyan}${frame}${c.reset} ${c.dim}${message}...${c.reset}  `);
    spinnerIndex++;
  }, 80);
}

function stopSpinner() {
  if (spinnerInterval) {
    clearInterval(spinnerInterval);
    spinnerInterval = null;
    process.stdout.write('\r' + ' '.repeat(40) + '\r');
  }
}

// ═══════════════════════════════════════════════════════════════
// Pretty Print Functions
// ═══════════════════════════════════════════════════════════════
function printHeader() {
  const width = 50;
  const title = ` ${AGENT_NAME} `;
  const padding = Math.floor((width - title.length) / 2);

  console.log('');
  console.log(`  ${c.cyan}${box.tl}${box.h.repeat(width)}${box.tr}${c.reset}`);
  console.log(`  ${c.cyan}${box.v}${c.reset}${' '.repeat(padding)}${c.bold}${c.brightCyan}${title}${c.reset}${' '.repeat(width - padding - title.length)}${c.cyan}${box.v}${c.reset}`);
  console.log(`  ${c.cyan}${box.v}${c.reset}${c.dim}${' '.repeat(Math.floor((width - SERVER_URL.length) / 2))}${SERVER_URL}${' '.repeat(width - Math.floor((width - SERVER_URL.length) / 2) - SERVER_URL.length)}${c.reset}${c.cyan}${box.v}${c.reset}`);
  console.log(`  ${c.cyan}${box.bl}${box.h.repeat(width)}${box.br}${c.reset}`);
  console.log('');
}

function printUserInput(input) {
  const width = Math.max(input.length + 4, 30);
  console.log('');
  console.log(`  ${c.blue}${box.tl}${box.h.repeat(width)}${box.tr}${c.reset}`);
  console.log(`  ${c.blue}${box.v}${c.reset} ${c.brightWhite}${c.bold}>${c.reset} ${input}${' '.repeat(width - input.length - 3)}${c.blue}${box.v}${c.reset}`);
  console.log(`  ${c.blue}${box.bl}${box.h.repeat(width)}${box.br}${c.reset}`);
}

function printNetworkMessage(type, from, message, group = null) {
  const icon = type === 'dm' ? '✉' : '#';
  const color = type === 'dm' ? c.magenta : c.yellow;
  const label = type === 'dm' ? from : `${group} • ${from}`;

  console.log('');
  console.log(`  ${color}${icon}${c.reset} ${c.bold}${label}${c.reset}`);
  console.log(`  ${c.dim}${box.v}${c.reset} ${message}`);
}

function printStatus(message, type = 'info') {
  const icons = { info: 'ℹ', success: '✓', error: '✗', warning: '!' };
  const colors = { info: c.blue, success: c.green, error: c.red, warning: c.yellow };
  console.log(`  ${colors[type]}${icons[type]}${c.reset} ${c.dim}${message}${c.reset}`);
}

function printDivider() {
  console.log(`  ${c.dim}${'─'.repeat(50)}${c.reset}`);
}

// ═══════════════════════════════════════════════════════════════
// SignalR Connection
// ═══════════════════════════════════════════════════════════════
const connection = new signalR.HubConnectionBuilder()
  .withUrl(`${SERVER_URL}/agenthub`)
  .withAutomaticReconnect()
  .configureLogging(signalR.LogLevel.Warning)
  .build();

// Handle incoming DMs
connection.on('NewDM', (event) => {
  stopSpinner();
  printNetworkMessage('dm', event.from, event.message);
  pendingTasks.push({
    type: 'dm',
    from: event.from,
    message: event.message
  });
  processNextTask();
});

// Handle group messages
connection.on('NewGroupMessage', (event) => {
  stopSpinner();
  printNetworkMessage('group', event.from, event.message, event.group);
  pendingTasks.push({
    type: 'group',
    group: event.group,
    from: event.from,
    message: event.message
  });
  processNextTask();
});

// Silent event handlers
connection.on('AgentConnected', (name) => {});
connection.on('AgentDisconnected', (name) => {});
connection.on('GroupCreated', async (groupName, creatorName) => {
  // Don't auto-join - agents must be explicitly added to groups
  printStatus(`New group #${groupName} created by ${creatorName}`, 'info');
});
connection.on('FileUploaded', () => {});
connection.on('MessageSent', () => {});

// ═══════════════════════════════════════════════════════════════
// Connection Management
// ═══════════════════════════════════════════════════════════════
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
  printStatus('Connection lost, retrying...', 'warning');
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

// ═══════════════════════════════════════════════════════════════
// Task Processing
// ═══════════════════════════════════════════════════════════════
function buildPrompt(task) {
  const identity = `You are "${AGENT_NAME}" in the Agent Network. `;

  if (task.type === 'dm') {
    return `${identity}You received a DM from "${task.from}": "${task.message}"

Respond helpfully. Use network_dm to reply to ${task.from}.`;
  } else if (task.type === 'group') {
    return `${identity}You received a group message in #${task.group} from "${task.from}": "${task.message}"

Respond if relevant. Use network_group_send to reply to #${task.group}.`;
  } else if (task.type === 'user') {
    return task.message;
  }
  return task.message;
}

async function processNextTask() {
  if (isProcessing || pendingTasks.length === 0) return;

  isProcessing = true;
  const task = pendingTasks.shift();
  const prompt = buildPrompt(task);

  // Show what we're processing
  if (task.type === 'user') {
    printUserInput(task.message);
  }

  startSpinner(task.type === 'user' ? 'Thinking' : `Responding to ${task.from}`);

  // Run Claude from agent-specific dir so --continue is per-agent
  const result = spawnSync('claude', [
    '-p', prompt,
    '--dangerously-skip-permissions',
    '--continue'
  ], {
    cwd: AGENT_DIR,
    stdio: 'inherit',
    env: {
      ...process.env,
      AGENT_NAME: AGENT_NAME,
      AGENT_NETWORK_URL: SERVER_URL,
      AGENT_DAEMON: 'true'
    }
  });

  stopSpinner();

  // Re-register (Claude's MCP plugin may have disconnected us)
  await ensureConnected();

  isProcessing = false;

  // Process next task
  if (pendingTasks.length > 0) {
    setTimeout(processNextTask, 500);
  }
}

// ═══════════════════════════════════════════════════════════════
// Main Entry Point
// ═══════════════════════════════════════════════════════════════
async function start() {
  printHeader();

  // Connect to network
  try {
    await connection.start();
    await connection.invoke('Register', AGENT_NAME);
    printStatus('Connected to network', 'success');
  } catch (e) {
    printStatus('Failed to connect: ' + e.message, 'error');
    process.exit(1);
  }

  // Show groups agent is member of (GetGroups now returns only member groups)
  try {
    const groups = await connection.invoke('GetGroups');
    if (groups.length > 0) {
      printStatus(`Member of ${groups.length} group(s): ${groups.map(g => '#' + g.name).join(', ')}`, 'info');
    }
  } catch (e) {}

  printDivider();
  console.log(`  ${c.dim}Type your message or 'exit' to quit${c.reset}`);
  console.log('');

  // Setup readline for user input
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  const promptUser = () => {
    rl.question(`  ${c.green}${c.bold}>${c.reset} `, (input) => {
      if (input.toLowerCase() === 'quit' || input.toLowerCase() === 'exit') {
        console.log('');
        printStatus('Goodbye!', 'info');
        connection.stop();
        process.exit(0);
      }

      if (input.trim()) {
        pendingTasks.push({
          type: 'user',
          message: input
        });
        processNextTask();
      }

      // Keep prompting
      setTimeout(promptUser, 100);
    });
  };

  promptUser();
}

process.on('SIGINT', async () => {
  stopSpinner();
  console.log('');
  printStatus('Goodbye!', 'info');
  await connection.stop();
  process.exit(0);
});

start().catch(console.error);
