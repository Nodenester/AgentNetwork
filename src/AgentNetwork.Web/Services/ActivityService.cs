using Microsoft.EntityFrameworkCore;
using AgentNetwork.Web.Data;
using AgentNetwork.Web.Data.Models;

namespace AgentNetwork.Web.Services;

public class ActivityService
{
    private readonly AppDbContext _db;

    public ActivityService(AppDbContext db)
    {
        _db = db;
    }

    public async Task LogActivityAsync(string description, string activityType, int? agentId = null)
    {
        var log = new ActivityLog
        {
            Description = description,
            ActivityType = activityType,
            Timestamp = DateTime.UtcNow,
            AgentId = agentId
        };

        _db.ActivityLogs.Add(log);
        await _db.SaveChangesAsync();
    }

    public async Task<List<ActivityLog>> GetRecentActivityAsync(int limit = 20)
    {
        return await _db.ActivityLogs
            .Include(a => a.Agent)
            .OrderByDescending(a => a.Timestamp)
            .Take(limit)
            .ToListAsync();
    }
}
