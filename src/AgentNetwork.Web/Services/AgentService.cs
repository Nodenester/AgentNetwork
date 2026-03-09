using Microsoft.EntityFrameworkCore;
using AgentNetwork.Web.Data;
using AgentNetwork.Web.Data.Models;

namespace AgentNetwork.Web.Services;

public class AgentService
{
    private readonly AppDbContext _db;

    public AgentService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<List<Agent>> GetAllAgentsAsync()
    {
        return await _db.Agents.OrderByDescending(a => a.IsOnline).ThenBy(a => a.Name).ToListAsync();
    }

    public async Task<Agent?> GetAgentByIdAsync(int id)
    {
        return await _db.Agents.FindAsync(id);
    }

    public async Task<Agent?> GetAgentByNameAsync(string name)
    {
        return await _db.Agents.FirstOrDefaultAsync(a => a.Name == name);
    }

    public async Task<Agent?> GetAgentByConnectionIdAsync(string connectionId)
    {
        return await _db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == connectionId);
    }

    public async Task<Agent> RegisterOrUpdateAgentAsync(string name, string connectionId)
    {
        var agent = await _db.Agents.FirstOrDefaultAsync(a => a.Name == name);

        if (agent == null)
        {
            agent = new Agent
            {
                Name = name,
                ConnectionId = connectionId,
                IsOnline = true,
                LastSeen = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow
            };
            _db.Agents.Add(agent);
        }
        else
        {
            agent.ConnectionId = connectionId;
            agent.IsOnline = true;
            agent.LastSeen = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync();
        return agent;
    }

    public async Task SetAgentOfflineAsync(string connectionId)
    {
        var agent = await _db.Agents.FirstOrDefaultAsync(a => a.ConnectionId == connectionId);
        if (agent != null)
        {
            agent.IsOnline = false;
            agent.LastSeen = DateTime.UtcNow;
            await _db.SaveChangesAsync();
        }
    }

    public async Task<int> GetOnlineCountAsync()
    {
        return await _db.Agents.CountAsync(a => a.IsOnline);
    }

    public async Task DeleteAgentAsync(int id)
    {
        var agent = await _db.Agents.FindAsync(id);
        if (agent != null)
        {
            // Delete related messages
            var messages = await _db.Messages
                .Where(m => m.SenderId == id || m.RecipientId == id)
                .ToListAsync();
            _db.Messages.RemoveRange(messages);

            // Delete the agent
            _db.Agents.Remove(agent);
            await _db.SaveChangesAsync();
        }
    }
}
