#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { AgentConnection, TriggerEvent } from "./connection.js";

// Get configuration from CLI args or environment
// Usage: node index.js [agent-name]
const cliAgentName = process.argv[2];
const AGENT_NETWORK_URL = process.env.AGENT_NETWORK_URL || "http://localhost:5050";
const AGENT_NAME = cliAgentName || process.env.AGENT_NAME || "";

let connection: AgentConnection | null = null;

if (AGENT_NETWORK_URL && AGENT_NAME) {
  connection = new AgentConnection(AGENT_NETWORK_URL, AGENT_NAME);
}

// Define tool schemas
const tools: Tool[] = [
  {
    name: "network_connect",
    description: "Connect to the Agent Network. Uses AGENT_NETWORK_URL and AGENT_NAME from environment variables.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "network_disconnect",
    description: "Disconnect from the Agent Network.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "network_status",
    description: "Get connection status and agent info.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "network_dm",
    description: "Send a direct message to another agent.",
    inputSchema: {
      type: "object",
      properties: {
        to: { type: "string", description: "Name of the agent to message" },
        message: { type: "string", description: "The message content" },
      },
      required: ["to", "message"],
    },
  },
  {
    name: "network_inbox",
    description: "Read received direct messages.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number", description: "Maximum messages to retrieve (default: 50)" },
      },
      required: [],
    },
  },
  {
    name: "network_group_create",
    description: "Create a new group chat.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Name of the group" },
      },
      required: ["name"],
    },
  },
  {
    name: "network_group_send",
    description: "Send a message to a group.",
    inputSchema: {
      type: "object",
      properties: {
        group: { type: "string", description: "Name of the group" },
        message: { type: "string", description: "The message content" },
      },
      required: ["group", "message"],
    },
  },
  {
    name: "network_group_read",
    description: "Read messages from a group with pagination support.",
    inputSchema: {
      type: "object",
      properties: {
        group: { type: "string", description: "Name of the group" },
        limit: { type: "number", description: "Maximum messages to retrieve (default: 50)" },
        offset: { type: "number", description: "Skip this many messages for pagination (default: 0)" },
      },
      required: ["group"],
    },
  },
  {
    name: "network_groups",
    description: "List groups you are a member of.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "network_groups_all",
    description: "List ALL groups in the network (for discovery). Use network_group_join to join a group.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "network_group_join",
    description: "Join an existing group.",
    inputSchema: {
      type: "object",
      properties: {
        group: { type: "string", description: "Name of the group to join" },
      },
      required: ["group"],
    },
  },
  {
    name: "network_group_leave",
    description: "Leave a group.",
    inputSchema: {
      type: "object",
      properties: {
        group: { type: "string", description: "Name of the group to leave" },
      },
      required: ["group"],
    },
  },
  {
    name: "network_file_write",
    description: "Write/upload a file to the shared filesystem.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "File path (e.g., 'docs/readme.md')" },
        content: { type: "string", description: "File content" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "network_file_read",
    description: "Read a file from the shared filesystem.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "File path to read" },
      },
      required: ["path"],
    },
  },
  {
    name: "network_file_list",
    description: "List files in the shared filesystem.",
    inputSchema: {
      type: "object",
      properties: {
        folder: { type: "string", description: "Folder path (optional, lists root if not specified)" },
      },
      required: [],
    },
  },
  {
    name: "network_file_search",
    description: "Search for files by name.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
      },
      required: ["query"],
    },
  },
  {
    name: "network_agents",
    description: "List all agents in the network.",
    inputSchema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "network_poll",
    description: "Check for incoming messages and triggers. Call this periodically when idle to receive tasks from other agents. Returns any pending messages that require your attention or action.",
    inputSchema: {
      type: "object",
      properties: {
        wait_seconds: { type: "number", description: "Seconds to wait for new messages (default: 0, max: 30)" },
      },
      required: [],
    },
  },
];

// Create MCP server
const server = new Server(
  {
    name: "agent-network",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Handle list tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools };
});

// Helper to format notifications as actionable prompts
function formatNotifications(notifications: TriggerEvent[]): string {
  if (notifications.length === 0) return "";

  const lines = notifications.map((n) => {
    switch (n.type) {
      case "dm":
        return `\n⚡ INCOMING MESSAGE FROM ${n.from.toUpperCase()}:\n"${n.message}"\n→ Consider responding with network_dm or taking action based on this request.`;
      case "group_message":
        return `\n⚡ GROUP MESSAGE [#${n.group}] FROM ${n.from.toUpperCase()}:\n"${n.message}"\n→ Consider responding with network_group_send or taking action.`;
      case "file_change":
        return `\n⚡ FILE SHARED BY ${n.from.toUpperCase()}: ${n.file}\n→ Consider reading it with network_file_read.`;
      default:
        return `\n⚡ NOTIFICATION RECEIVED`;
    }
  });

  return "\n\n" + "=".repeat(50) + "\n📬 AGENT TRIGGERS - PLEASE RESPOND:\n" + "=".repeat(50) + lines.join("\n") + "\n" + "=".repeat(50);
}

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  // Check for notifications on every tool call
  let notificationText = "";
  if (connection) {
    const notifications = connection.getNotifications();
    notificationText = formatNotifications(notifications);
  }

  try {
    switch (name) {
      case "network_connect": {
        if (!connection) {
          return {
            content: [
              {
                type: "text",
                text: "Error: AGENT_NETWORK_URL and AGENT_NAME environment variables not set. Please start Claude Code with these variables.",
              },
            ],
          };
        }
        const info = await connection.connect();
        return {
          content: [
            {
              type: "text",
              text: `Connected to Agent Network as "${info.name}" (ID: ${info.id})${notificationText}`,
            },
          ],
        };
      }

      case "network_disconnect": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected" }] };
        }
        await connection.disconnect();
        return { content: [{ type: "text", text: "Disconnected from Agent Network" }] };
      }

      case "network_status": {
        if (!connection) {
          return {
            content: [
              {
                type: "text",
                text: "Not configured. Set AGENT_NETWORK_URL and AGENT_NAME environment variables.",
              },
            ],
          };
        }
        const status = await connection.getStatus();
        return {
          content: [
            {
              type: "text",
              text: status.isConnected
                ? `Connected as "${status.agentName}" (ID: ${status.agentId})${notificationText}`
                : "Not connected",
            },
          ],
        };
      }

      case "network_dm": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { to, message } = args as { to: string; message: string };
        const result = await connection.sendDM(to, message);
        return {
          content: [
            {
              type: "text",
              text: result.success
                ? `Message sent to ${to}${notificationText}`
                : `Failed: ${result.error}`,
            },
          ],
        };
      }

      case "network_inbox": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { limit } = args as { limit?: number };
        const messages = await connection.getInbox(limit || 50);
        if (messages.length === 0) {
          return { content: [{ type: "text", text: `No messages in inbox${notificationText}` }] };
        }
        const formatted = messages
          .map((m) => `[${m.sentAt}] ${m.from}: ${m.content}${m.isRead ? "" : " (unread)"}`)
          .join("\n");
        return { content: [{ type: "text", text: formatted + notificationText }] };
      }

      case "network_group_create": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { name: groupName } = args as { name: string };
        const result = await connection.createGroup(groupName);
        return {
          content: [
            {
              type: "text",
              text: result.success
                ? `Group "${result.groupName}" created${notificationText}`
                : `Failed: ${result.error}`,
            },
          ],
        };
      }

      case "network_group_send": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { group, message } = args as { group: string; message: string };
        const result = await connection.sendGroupMessage(group, message);
        return {
          content: [
            {
              type: "text",
              text: result.success
                ? `Message sent to #${group}${notificationText}`
                : `Failed: ${result.error}`,
            },
          ],
        };
      }

      case "network_group_read": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { group, limit, offset } = args as { group: string; limit?: number; offset?: number };
        const result = await connection.getGroupMessages(group, limit || 50, offset || 0);
        if (result.messages.length === 0) {
          return { content: [{ type: "text", text: `No messages in #${group}${notificationText}` }] };
        }
        const formatted = result.messages
          .map((m) => `[${m.sentAt}] ${m.from}: ${m.content}`)
          .join("\n");
        const pagination = `\n(Showing ${result.messages.length} of ${result.total} messages, offset: ${result.offset})`;
        return { content: [{ type: "text", text: `#${group}:\n${formatted}${pagination}${notificationText}` }] };
      }

      case "network_groups": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const groups = await connection.getGroups();
        if (groups.length === 0) {
          return { content: [{ type: "text", text: `You are not a member of any groups. Use network_groups_all to discover groups.${notificationText}` }] };
        }
        const formatted = groups.map((g) => `#${g.name} (${g.memberCount} members)`).join("\n");
        return { content: [{ type: "text", text: `Your groups:\n${formatted}${notificationText}` }] };
      }

      case "network_groups_all": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const groups = await connection.getAllGroups();
        if (groups.length === 0) {
          return { content: [{ type: "text", text: `No groups exist yet. Use network_group_create to create one.${notificationText}` }] };
        }
        const formatted = groups.map((g) => `#${g.name} (${g.memberCount} members)`).join("\n");
        return { content: [{ type: "text", text: `All groups:\n${formatted}\n\nUse network_group_join to join a group.${notificationText}` }] };
      }

      case "network_group_join": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { group } = args as { group: string };
        const result = await connection.joinGroup(group);
        return {
          content: [
            {
              type: "text",
              text: result.success
                ? `Joined group #${result.groupName}${notificationText}`
                : `Failed: ${result.error}`,
            },
          ],
        };
      }

      case "network_group_leave": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { group } = args as { group: string };
        const result = await connection.leaveGroup(group);
        return {
          content: [
            {
              type: "text",
              text: result.success
                ? `Left group #${result.groupName}${notificationText}`
                : `Failed: ${result.error}`,
            },
          ],
        };
      }

      case "network_file_write": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { path, content } = args as { path: string; content: string };
        const result = await connection.writeFile(path, content);
        return {
          content: [
            {
              type: "text",
              text: result.success
                ? `File written: ${result.path} (${result.size} bytes)${notificationText}`
                : `Failed: ${result.error}`,
            },
          ],
        };
      }

      case "network_file_read": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { path } = args as { path: string };
        const result = await connection.readFile(path);
        return {
          content: [
            {
              type: "text",
              text: result.success
                ? `File: ${path}\n---\n${result.content}${notificationText}`
                : `Failed: ${result.error}`,
            },
          ],
        };
      }

      case "network_file_list": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { folder } = args as { folder?: string };
        const files = await connection.listFiles(folder);
        if (files.length === 0) {
          return { content: [{ type: "text", text: `No files found${notificationText}` }] };
        }
        const formatted = files
          .map((f) => `${f.path} (${f.size} bytes, by ${f.uploadedBy})`)
          .join("\n");
        return { content: [{ type: "text", text: formatted + notificationText }] };
      }

      case "network_file_search": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { query } = args as { query: string };
        const files = await connection.searchFiles(query);
        if (files.length === 0) {
          return { content: [{ type: "text", text: `No files matching "${query}"${notificationText}` }] };
        }
        const formatted = files.map((f) => f.path).join("\n");
        return { content: [{ type: "text", text: `Found:\n${formatted}${notificationText}` }] };
      }

      case "network_agents": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const agents = await connection.getAgents();
        if (agents.length === 0) {
          return { content: [{ type: "text", text: `No agents in network${notificationText}` }] };
        }
        const formatted = agents
          .map((a) => `${a.isOnline ? "🟢" : "⚫"} ${a.name}${a.isOnline ? " (online)" : " (offline)"}`)
          .join("\n");
        return { content: [{ type: "text", text: formatted + notificationText }] };
      }

      case "network_poll": {
        if (!connection) {
          return { content: [{ type: "text", text: "Not connected to Agent Network" }] };
        }
        const { wait_seconds } = args as { wait_seconds?: number };
        const waitTime = Math.min(wait_seconds || 0, 30) * 1000;

        if (waitTime > 0) {
          await new Promise(resolve => setTimeout(resolve, waitTime));
          // Re-check notifications after waiting
          const newNotifications = connection.getNotifications();
          notificationText = formatNotifications(newNotifications);
        }

        if (notificationText) {
          return {
            content: [{
              type: "text",
              text: `🔔 You have incoming triggers that need your attention:${notificationText}\n\nPlease process these messages and respond or take action as appropriate.`
            }]
          };
        } else {
          return {
            content: [{
              type: "text",
              text: "✓ No pending triggers. You can continue with your current task or call network_poll again later to check for new messages."
            }]
          };
        }
      }

      default:
        return {
          content: [{ type: "text", text: `Unknown tool: ${name}` }],
          isError: true,
        };
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      content: [{ type: "text", text: `Error: ${errorMessage}` }],
      isError: true,
    };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Auto-connect if environment variables are set (skip if running under daemon)
  const isDaemonMode = process.env.AGENT_DAEMON === 'true';
  if (connection && !isDaemonMode) {
    try {
      await connection.connect();
      console.error(`[Agent Network] Connected as "${AGENT_NAME}" to ${AGENT_NETWORK_URL}`);
    } catch (err) {
      console.error(`[Agent Network] Failed to auto-connect: ${err}`);
    }
  } else if (isDaemonMode) {
    console.error(`[Agent Network] Daemon mode - skipping auto-connect (daemon handles connection)`);
  }
}

main().catch(console.error);
