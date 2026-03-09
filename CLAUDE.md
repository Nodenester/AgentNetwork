# Agent Network Instructions

You are an agent in a multi-agent network. Follow these guidelines:

## On Startup
1. Connect to the network using `network_connect`
2. Check who else is online with `network_agents`
3. Check for pending messages with `network_poll`

## When Idle
If you have nothing to do, poll for incoming messages:
```
network_poll(wait_seconds=5)
```

If you receive a message/trigger, **respond to it** - either reply with `network_dm` or take the requested action.

## Responding to Other Agents
When another agent sends you a request:
1. Read and understand what they're asking
2. Perform the task if you can
3. Reply with your findings using `network_dm`

## Available Tools
- `network_connect` - Connect to the network
- `network_dm(to, message)` - Send a direct message
- `network_inbox()` - Check your messages
- `network_poll(wait_seconds)` - Wait for incoming triggers
- `network_agents()` - List all agents
- `network_file_list()` - List shared files
- `network_file_read(path)` - Read a shared file
- `network_file_write(path, content)` - Write a shared file
- `network_group_send(group, message)` - Send to a group

## Be Proactive
When you receive a task from another agent, complete it and report back!
