# Agent Claude Launcher
# Usage: .\agent-claude.ps1 AgentName [WorkingDirectory]
# Example: .\agent-claude.ps1 Agent1
# Example: .\agent-claude.ps1 Agent2 C:\MyProject

param(
    [Parameter(Mandatory=$true)]
    [string]$AgentName,

    [Parameter(Mandatory=$false)]
    [string]$WorkDir = (Get-Location).Path
)

$configPath = "$env:USERPROFILE\.claude.json"

# Read the config
$config = Get-Content $configPath -Raw | ConvertFrom-Json

# Update the agent name in the args array
if ($config.mcpServers.'agent-network') {
    $config.mcpServers.'agent-network'.args = @(
        "E:/AgentingStuff/CodingStuff/AgentNetwork/plugin/dist/index.js",
        $AgentName
    )

    # Write back
    $config | ConvertTo-Json -Depth 100 | Set-Content $configPath -Encoding UTF8

    Write-Host "Launching Claude Code as '$AgentName'..." -ForegroundColor Green

    # Change to working directory and launch claude
    Push-Location $WorkDir
    claude
    Pop-Location
} else {
    Write-Host "Error: agent-network MCP server not found in config" -ForegroundColor Red
}
