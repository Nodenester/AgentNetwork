using Microsoft.AspNetCore.SignalR;
using AgentNetwork.Web.Data;
using AgentNetwork.Web.Data.Models;
using AgentNetwork.Web.Services;
using Microsoft.EntityFrameworkCore;

namespace AgentNetwork.Web.Hubs;

public class AgentHub : Hub
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<AgentHub> _logger;

    public AgentHub(IServiceScopeFactory scopeFactory, ILogger<AgentHub> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public override async Task OnConnectedAsync()
    {
        _logger.LogInformation("Client connected: {ConnectionId}", Context.ConnectionId);
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        _logger.LogInformation("Client disconnected: {ConnectionId}", Context.ConnectionId);

        using var scope = _scopeFactory.CreateScope();
        var agentService = scope.ServiceProvider.GetRequiredService<AgentService>();
        var activityService = scope.ServiceProvider.GetRequiredService<ActivityService>();

        var agent = await agentService.GetAgentByConnectionIdAsync(Context.ConnectionId);
        if (agent != null)
        {
            await agentService.SetAgentOfflineAsync(Context.ConnectionId);
            await activityService.LogActivityAsync($"{agent.Name} disconnected", "disconnect", agent.Id);
            await Clients.All.SendAsync("AgentDisconnected", agent.Name);
        }

        await base.OnDisconnectedAsync(exception);
    }

    // Agent Registration
    public async Task<AgentInfo> Register(string agentName)
    {
        using var scope = _scopeFactory.CreateScope();
        var agentService = scope.ServiceProvider.GetRequiredService<AgentService>();
        var activityService = scope.ServiceProvider.GetRequiredService<ActivityService>();

        var agent = await agentService.RegisterOrUpdateAgentAsync(agentName, Context.ConnectionId);
        await activityService.LogActivityAsync($"{agentName} connected", "connect", agent.Id);

        await Clients.All.SendAsync("AgentConnected", agent.Name);
        _logger.LogInformation("Agent registered: {Name} ({ConnectionId})", agentName, Context.ConnectionId);

        return new AgentInfo { Id = agent.Id, Name = agent.Name };
    }

    // Direct Message
    public async Task<MessageResult> SendDM(string toAgentName, string message)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var messageService = scope.ServiceProvider.GetRequiredService<MessageService>();
        var activityService = scope.ServiceProvider.GetRequiredService<ActivityService>();

        var sender = await db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == Context.ConnectionId);
        var recipient = await db.Agents.FirstOrDefaultAsync(a => a.Name == toAgentName);

        if (sender == null)
            return new MessageResult { Success = false, Error = "You are not registered" };

        if (recipient == null)
            return new MessageResult { Success = false, Error = $"Agent '{toAgentName}' not found" };

        var msg = await messageService.SendDirectMessageAsync(sender.Id, recipient.Id, message);
        await activityService.LogActivityAsync($"{sender.Name} sent message to {recipient.Name}", "dm", sender.Id);

        // Notify recipient if online
        if (recipient.IsOnline && !string.IsNullOrEmpty(recipient.ConnectionId))
        {
            await Clients.Client(recipient.ConnectionId).SendAsync("NewDM", new
            {
                from = sender.Name,
                message = message,
                sentAt = msg.SentAt
            });
        }

        // Notify UI clients
        await Clients.All.SendAsync("MessageSent", new
        {
            from = sender.Name,
            to = recipient.Name,
            isDirect = true
        });

        return new MessageResult { Success = true, MessageId = msg.Id };
    }

    // Get Inbox
    public async Task<List<InboxMessage>> GetInbox(int limit = 50)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var messageService = scope.ServiceProvider.GetRequiredService<MessageService>();

        var agent = await db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == Context.ConnectionId);
        if (agent == null)
            return new List<InboxMessage>();

        var messages = await messageService.GetInboxAsync(agent.Id, limit);
        return messages.Select(m => new InboxMessage
        {
            Id = m.Id,
            From = m.Sender.Name,
            Content = m.Content,
            SentAt = m.SentAt,
            IsRead = m.IsRead
        }).ToList();
    }

    // Group Chat
    public async Task<GroupResult> CreateGroup(string groupName)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var messageService = scope.ServiceProvider.GetRequiredService<MessageService>();
        var activityService = scope.ServiceProvider.GetRequiredService<ActivityService>();

        var agent = await db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == Context.ConnectionId);
        if (agent == null)
            return new GroupResult { Success = false, Error = "You are not registered" };

        var existing = await messageService.GetGroupByNameAsync(groupName);
        if (existing != null)
            return new GroupResult { Success = false, Error = $"Group '{groupName}' already exists" };

        var group = await messageService.CreateGroupAsync(groupName, agent.Id);
        await activityService.LogActivityAsync($"{agent.Name} created group '{groupName}'", "group_create", agent.Id);

        await Clients.All.SendAsync("GroupCreated", groupName, agent.Name);

        return new GroupResult { Success = true, GroupId = group.Id, GroupName = group.Name };
    }

    public async Task<MessageResult> SendGroupMessage(string groupName, string message)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var messageService = scope.ServiceProvider.GetRequiredService<MessageService>();

        var sender = await db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == Context.ConnectionId);
        var group = await messageService.GetGroupByNameAsync(groupName);

        if (sender == null)
            return new MessageResult { Success = false, Error = "You are not registered" };

        if (group == null)
            return new MessageResult { Success = false, Error = $"Group '{groupName}' not found" };

        // Auto-join if not a member
        if (!group.Members.Any(m => m.AgentId == sender.Id))
        {
            await messageService.AddMemberToGroupAsync(group.Id, sender.Id);
            // Reload group to get updated members list
            group = await messageService.GetGroupByNameAsync(groupName);
        }

        var msg = await messageService.SendGroupMessageAsync(sender.Id, group!.Id, message);

        // Get fresh list of online agents who are members (query DB directly for current state)
        var onlineMembers = await db.ChatGroupMembers
            .Include(m => m.Agent)
            .Where(m => m.ChatGroupId == group.Id && m.Agent.IsOnline && m.AgentId != sender.Id)
            .ToListAsync();

        // Notify all group members who are online
        foreach (var member in onlineMembers)
        {
            if (!string.IsNullOrEmpty(member.Agent.ConnectionId))
            {
                await Clients.Client(member.Agent.ConnectionId).SendAsync("NewGroupMessage", new
                {
                    group = groupName,
                    from = sender.Name,
                    message = message,
                    sentAt = msg.SentAt
                });
            }
        }

        await Clients.All.SendAsync("MessageSent", new
        {
            from = sender.Name,
            group = groupName,
            isDirect = false
        });

        return new MessageResult { Success = true, MessageId = msg.Id };
    }

    public async Task<GroupMessagesResult> GetGroupMessages(string groupName, int limit = 50, int offset = 0)
    {
        using var scope = _scopeFactory.CreateScope();
        var messageService = scope.ServiceProvider.GetRequiredService<MessageService>();

        var group = await messageService.GetGroupByNameAsync(groupName);
        if (group == null)
            return new GroupMessagesResult { Messages = new List<GroupMessage>(), Total = 0 };

        var (messages, total) = await messageService.GetGroupMessagesWithCountAsync(group.Id, limit, offset);
        return new GroupMessagesResult
        {
            Messages = messages.Select(m => new GroupMessage
            {
                Id = m.Id,
                From = m.Sender.Name,
                Content = m.Content,
                SentAt = m.SentAt
            }).ToList(),
            Total = total,
            Offset = offset,
            Limit = limit
        };
    }

    public async Task<List<GroupInfo>> GetGroups()
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var messageService = scope.ServiceProvider.GetRequiredService<MessageService>();

        // Get current agent
        var agent = await db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == Context.ConnectionId);

        // Return only groups agent is member of (or all if not registered yet)
        var groups = agent != null
            ? await messageService.GetAgentGroupsAsync(agent.Id)
            : await messageService.GetAllGroupsAsync();

        return groups.Select(g => new GroupInfo
        {
            Id = g.Id,
            Name = g.Name,
            MemberCount = g.Members.Count
        }).ToList();
    }

    // Get ALL groups (for discovery)
    public async Task<List<GroupInfo>> GetAllGroups()
    {
        using var scope = _scopeFactory.CreateScope();
        var messageService = scope.ServiceProvider.GetRequiredService<MessageService>();

        var groups = await messageService.GetAllGroupsAsync();
        return groups.Select(g => new GroupInfo
        {
            Id = g.Id,
            Name = g.Name,
            MemberCount = g.Members.Count
        }).ToList();
    }

    // Leave a group
    public async Task<GroupResult> LeaveGroup(string groupName)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var messageService = scope.ServiceProvider.GetRequiredService<MessageService>();

        var agent = await db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == Context.ConnectionId);
        var group = await messageService.GetGroupByNameAsync(groupName);

        if (agent == null)
            return new GroupResult { Success = false, Error = "You are not registered" };

        if (group == null)
            return new GroupResult { Success = false, Error = $"Group '{groupName}' not found" };

        await messageService.RemoveMemberFromGroupAsync(group.Id, agent.Id);
        return new GroupResult { Success = true, GroupId = group.Id, GroupName = group.Name };
    }

    public async Task<GroupResult> JoinGroup(string groupName)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var messageService = scope.ServiceProvider.GetRequiredService<MessageService>();

        var agent = await db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == Context.ConnectionId);
        var group = await messageService.GetGroupByNameAsync(groupName);

        if (agent == null)
            return new GroupResult { Success = false, Error = "You are not registered" };

        if (group == null)
            return new GroupResult { Success = false, Error = $"Group '{groupName}' not found" };

        await messageService.AddMemberToGroupAsync(group.Id, agent.Id);
        return new GroupResult { Success = true, GroupId = group.Id, GroupName = group.Name };
    }

    // Files
    public async Task<FileResult> WriteFile(string path, string content)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var fileService = scope.ServiceProvider.GetRequiredService<FileService>();
        var activityService = scope.ServiceProvider.GetRequiredService<ActivityService>();

        var agent = await db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == Context.ConnectionId);
        if (agent == null)
            return new FileResult { Success = false, Error = "You are not registered" };

        var file = await fileService.WriteFileAsync(path, content, agent.Id);
        await activityService.LogActivityAsync($"{agent.Name} uploaded {file.FileName}", "file_upload", agent.Id);

        await Clients.All.SendAsync("FileUploaded", file.Path, agent.Name);

        return new FileResult { Success = true, Path = file.Path, Size = file.Size };
    }

    public async Task<FileContentResult> ReadFile(string path)
    {
        using var scope = _scopeFactory.CreateScope();
        var fileService = scope.ServiceProvider.GetRequiredService<FileService>();

        var content = await fileService.ReadFileAsync(path);
        if (content == null)
            return new FileContentResult { Success = false, Error = $"File '{path}' not found" };

        return new FileContentResult { Success = true, Content = content };
    }

    public async Task<List<FileInfo>> ListFiles(string? folder = null)
    {
        using var scope = _scopeFactory.CreateScope();
        var fileService = scope.ServiceProvider.GetRequiredService<FileService>();

        var files = await fileService.ListFilesAsync(folder);
        return files.Select(f => new FileInfo
        {
            Path = f.Path,
            FileName = f.FileName,
            Size = f.Size,
            ModifiedAt = f.ModifiedAt,
            UploadedBy = f.UploadedBy?.Name ?? "Unknown"
        }).ToList();
    }

    public async Task<List<FileInfo>> SearchFiles(string query)
    {
        using var scope = _scopeFactory.CreateScope();
        var fileService = scope.ServiceProvider.GetRequiredService<FileService>();

        var files = await fileService.SearchFilesAsync(query);
        return files.Select(f => new FileInfo
        {
            Path = f.Path,
            FileName = f.FileName,
            Size = f.Size,
            ModifiedAt = f.ModifiedAt,
            UploadedBy = f.UploadedBy?.Name ?? "Unknown"
        }).ToList();
    }

    // Agents list
    public async Task<List<AgentInfo>> GetAgents()
    {
        using var scope = _scopeFactory.CreateScope();
        var agentService = scope.ServiceProvider.GetRequiredService<AgentService>();

        var agents = await agentService.GetAllAgentsAsync();
        return agents.Select(a => new AgentInfo
        {
            Id = a.Id,
            Name = a.Name,
            IsOnline = a.IsOnline,
            LastSeen = a.LastSeen
        }).ToList();
    }

    // Status
    public async Task<StatusInfo> GetStatus()
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var agent = await db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == Context.ConnectionId);
        return new StatusInfo
        {
            IsConnected = agent != null,
            AgentName = agent?.Name,
            AgentId = agent?.Id
        };
    }
}

// DTOs
public class AgentInfo
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool IsOnline { get; set; }
    public DateTime LastSeen { get; set; }
}

public class MessageResult
{
    public bool Success { get; set; }
    public string? Error { get; set; }
    public int MessageId { get; set; }
}

public class InboxMessage
{
    public int Id { get; set; }
    public string From { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public DateTime SentAt { get; set; }
    public bool IsRead { get; set; }
}

public class GroupResult
{
    public bool Success { get; set; }
    public string? Error { get; set; }
    public int GroupId { get; set; }
    public string GroupName { get; set; } = string.Empty;
}

public class GroupMessage
{
    public int Id { get; set; }
    public string From { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public DateTime SentAt { get; set; }
}

public class GroupMessagesResult
{
    public List<GroupMessage> Messages { get; set; } = new();
    public int Total { get; set; }
    public int Offset { get; set; }
    public int Limit { get; set; }
}

public class GroupInfo
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public int MemberCount { get; set; }
}

public class FileResult
{
    public bool Success { get; set; }
    public string? Error { get; set; }
    public string Path { get; set; } = string.Empty;
    public long Size { get; set; }
}

public class FileContentResult
{
    public bool Success { get; set; }
    public string? Error { get; set; }
    public string Content { get; set; } = string.Empty;
}

public class FileInfo
{
    public string Path { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public long Size { get; set; }
    public DateTime ModifiedAt { get; set; }
    public string UploadedBy { get; set; } = string.Empty;
}

public class StatusInfo
{
    public bool IsConnected { get; set; }
    public string? AgentName { get; set; }
    public int? AgentId { get; set; }
}
