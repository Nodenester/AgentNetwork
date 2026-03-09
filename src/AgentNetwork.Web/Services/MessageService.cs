using Microsoft.EntityFrameworkCore;
using AgentNetwork.Web.Data;
using AgentNetwork.Web.Data.Models;

namespace AgentNetwork.Web.Services;

public class MessageService
{
    private readonly AppDbContext _db;

    public MessageService(AppDbContext db)
    {
        _db = db;
    }

    // Direct Messages
    public async Task<Message> SendDirectMessageAsync(int senderId, int recipientId, string content)
    {
        var message = new Message
        {
            SenderId = senderId,
            RecipientId = recipientId,
            Content = content,
            SentAt = DateTime.UtcNow,
            IsRead = false
        };

        _db.Messages.Add(message);
        await _db.SaveChangesAsync();
        return message;
    }

    public async Task<List<Message>> GetDirectMessagesAsync(int agentId, int otherAgentId, int limit = 50)
    {
        return await _db.Messages
            .Include(m => m.Sender)
            .Include(m => m.Recipient)
            .Where(m => (m.SenderId == agentId && m.RecipientId == otherAgentId) ||
                       (m.SenderId == otherAgentId && m.RecipientId == agentId))
            .OrderByDescending(m => m.SentAt)
            .Take(limit)
            .OrderBy(m => m.SentAt)
            .ToListAsync();
    }

    public async Task<List<Message>> GetInboxAsync(int agentId, int limit = 50)
    {
        return await _db.Messages
            .Include(m => m.Sender)
            .Where(m => m.RecipientId == agentId)
            .OrderByDescending(m => m.SentAt)
            .Take(limit)
            .ToListAsync();
    }

    // Group Messages
    public async Task<ChatGroup> CreateGroupAsync(string name, int creatorId)
    {
        var group = new ChatGroup
        {
            Name = name,
            CreatedAt = DateTime.UtcNow,
            CreatedById = creatorId
        };

        _db.ChatGroups.Add(group);
        await _db.SaveChangesAsync();

        // Add creator as member
        await AddMemberToGroupAsync(group.Id, creatorId);

        return group;
    }

    public async Task<List<ChatGroup>> GetAllGroupsAsync()
    {
        return await _db.ChatGroups
            .Include(g => g.Members)
            .ThenInclude(m => m.Agent)
            .OrderBy(g => g.Name)
            .ToListAsync();
    }

    public async Task<List<ChatGroup>> GetAgentGroupsAsync(int agentId)
    {
        return await _db.ChatGroups
            .Include(g => g.Members)
            .ThenInclude(m => m.Agent)
            .Where(g => g.Members.Any(m => m.AgentId == agentId))
            .OrderBy(g => g.Name)
            .ToListAsync();
    }

    public async Task<ChatGroup?> GetGroupByNameAsync(string name)
    {
        return await _db.ChatGroups
            .Include(g => g.Members)
            .ThenInclude(m => m.Agent)
            .FirstOrDefaultAsync(g => g.Name == name);
    }

    public async Task<ChatGroup?> GetGroupByIdAsync(int id)
    {
        return await _db.ChatGroups
            .Include(g => g.Members)
            .ThenInclude(m => m.Agent)
            .FirstOrDefaultAsync(g => g.Id == id);
    }

    public async Task AddMemberToGroupAsync(int groupId, int agentId)
    {
        var exists = await _db.ChatGroupMembers
            .AnyAsync(m => m.ChatGroupId == groupId && m.AgentId == agentId);

        if (!exists)
        {
            _db.ChatGroupMembers.Add(new ChatGroupMember
            {
                ChatGroupId = groupId,
                AgentId = agentId,
                JoinedAt = DateTime.UtcNow
            });
            await _db.SaveChangesAsync();
        }
    }

    public async Task RemoveMemberFromGroupAsync(int groupId, int agentId)
    {
        var member = await _db.ChatGroupMembers
            .FirstOrDefaultAsync(m => m.ChatGroupId == groupId && m.AgentId == agentId);

        if (member != null)
        {
            _db.ChatGroupMembers.Remove(member);
            await _db.SaveChangesAsync();
        }
    }

    public async Task<bool> IsMemberOfGroupAsync(int groupId, int agentId)
    {
        return await _db.ChatGroupMembers
            .AnyAsync(m => m.ChatGroupId == groupId && m.AgentId == agentId);
    }

    public async Task<Message> SendGroupMessageAsync(int senderId, int groupId, string content)
    {
        var message = new Message
        {
            SenderId = senderId,
            ChatGroupId = groupId,
            Content = content,
            SentAt = DateTime.UtcNow,
            IsRead = false
        };

        _db.Messages.Add(message);
        await _db.SaveChangesAsync();
        return message;
    }

    public async Task<List<Message>> GetGroupMessagesAsync(int groupId, int limit = 50)
    {
        return await _db.Messages
            .Include(m => m.Sender)
            .Where(m => m.ChatGroupId == groupId)
            .OrderByDescending(m => m.SentAt)
            .Take(limit)
            .OrderBy(m => m.SentAt)
            .ToListAsync();
    }

    public async Task<(List<Message> Messages, int Total)> GetGroupMessagesWithCountAsync(int groupId, int limit = 50, int offset = 0)
    {
        var query = _db.Messages
            .Include(m => m.Sender)
            .Where(m => m.ChatGroupId == groupId);

        var total = await query.CountAsync();

        var messages = await query
            .OrderByDescending(m => m.SentAt)
            .Skip(offset)
            .Take(limit)
            .OrderBy(m => m.SentAt)
            .ToListAsync();

        return (messages, total);
    }

    // Get all conversations for an agent (for sidebar)
    public async Task<List<(Agent OtherAgent, Message LastMessage)>> GetDirectConversationsAsync(int agentId)
    {
        var messages = await _db.Messages
            .Include(m => m.Sender)
            .Include(m => m.Recipient)
            .Where(m => m.ChatGroupId == null && (m.SenderId == agentId || m.RecipientId == agentId))
            .ToListAsync();

        var conversations = messages
            .GroupBy(m => m.SenderId == agentId ? m.RecipientId : m.SenderId)
            .Select(g =>
            {
                var lastMessage = g.OrderByDescending(m => m.SentAt).First();
                var otherAgent = lastMessage.SenderId == agentId ? lastMessage.Recipient! : lastMessage.Sender;
                return (OtherAgent: otherAgent, LastMessage: lastMessage);
            })
            .OrderByDescending(c => c.LastMessage.SentAt)
            .ToList();

        return conversations;
    }
}
