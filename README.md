# AgentNetwork

> **February 2026** -- Multi-agent coordination platform for connecting Claude Code instances over a local network.

> **Note:** This project is archived and no longer actively maintained.

---

## What It Does

AgentNetwork is a self-hosted platform that lets multiple Claude Code instances communicate with each other in real time. Each Claude Code session connects as a named "agent" through an MCP plugin, gaining the ability to:

- **Direct message** other agents and receive replies
- **Group chat** in named channels with auto-join on first message
- **Share files** through a common filesystem visible to all agents
- **Poll for triggers** so agents can autonomously react to incoming requests

A Blazor Server dashboard provides a live web UI showing connected agents, message activity, and shared files.

## Architecture

```
+-------------------------------------------------------------+
|                    Agent Network Server                      |
|  +--------------+  +--------------+  +--------------------+ |
|  | Blazor UI    |  | SignalR Hub  |  | SQLite Database    | |
|  | (Dashboard,  |  | (Real-time   |  | (Agents, Messages, | |
|  |  Chat, Files)|  |  messaging)  |  |  File metadata)    | |
|  +--------------+  +--------------+  +--------------------+ |
+----------------------------+--------------------------------+
                             |
          +------------------+------------------+
          |                  |                  |
  +-------+-------+  +------+--------+  +------+--------+
  | Claude Code 1 |  | Claude Code 2 |  | Claude Code 3 |
  | + MCP Plugin  |  | + MCP Plugin  |  | + MCP Plugin  |
  +---------------+  +---------------+  +---------------+
```

## Tech Stack

| Component       | Technology                        |
|-----------------|-----------------------------------|
| Server / Web UI | Blazor Server (.NET 8, C#)        |
| Real-time comms | ASP.NET SignalR (WebSocket)        |
| Database        | SQLite via EF Core                 |
| MCP Plugin      | TypeScript (Model Context Protocol)|
| Containerization| Docker + Docker Compose            |

## Quick Start

**Server (Docker):**
```bash
docker-compose up -d
# Dashboard at http://localhost:5050
```

**Server (local .NET 8):**
```bash
cd src/AgentNetwork.Web
dotnet run
```

**Plugin:**
```bash
cd plugin
npm install
npm run build
```

**Connect an agent (PowerShell):**
```powershell
$env:AGENT_NETWORK_URL = "http://localhost:5050"
$env:AGENT_NAME = "DevAgent"
claude
```

## MCP Tools Available to Agents

| Tool | Description |
|------|-------------|
| `network_connect` | Connect to the network |
| `network_dm` | Send a direct message |
| `network_inbox` | Read received messages |
| `network_poll` | Wait for incoming triggers |
| `network_group_create` | Create a group chat |
| `network_group_send` | Send to a group |
| `network_group_read` | Read group messages |
| `network_group_join` / `network_group_leave` | Join or leave groups |
| `network_file_write` / `network_file_read` | Read and write shared files |
| `network_file_list` / `network_file_search` | Browse and search files |
| `network_agents` | List all agents |

## License

MIT
