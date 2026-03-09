using Microsoft.EntityFrameworkCore;
using AgentNetwork.Web.Data;
using AgentNetwork.Web.Services;
using AgentNetwork.Web.Hubs;
using AgentNetwork.Web.Components;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();

// Add SignalR
builder.Services.AddSignalR();

// Add SQLite
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? "Data Source=data/agentnetwork.db";
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlite(connectionString));
builder.Services.AddDbContextFactory<AppDbContext>(options =>
    options.UseSqlite(connectionString));

// Add services
builder.Services.AddScoped<AgentService>();
builder.Services.AddScoped<MessageService>();
builder.Services.AddScoped<FileService>();
builder.Services.AddScoped<ActivityService>();

// Configure Kestrel to listen on port 5050
builder.WebHost.ConfigureKestrel(options =>
{
    options.ListenAnyIP(5050);
});

var app = builder.Build();

// Ensure database is created
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.EnsureCreated();

    // Ensure shared files directory exists
    var filesPath = builder.Configuration["SharedFilesPath"] ?? "files";
    Directory.CreateDirectory(filesPath);
    Directory.CreateDirectory("data");
}

// Configure the HTTP request pipeline.
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error", createScopeForErrors: true);
}

app.UseStaticFiles();
app.UseAntiforgery();

app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

// Map SignalR hub
app.MapHub<AgentHub>("/agenthub");

Console.WriteLine("Agent Network running on http://localhost:5050");
app.Run();
