@echo off
REM Agent Claude Launcher
REM Usage: agent-claude.bat AgentName
REM Example: agent-claude.bat Agent1

if "%~1"=="" (
    echo Usage: agent-claude.bat AgentName
    echo Example: agent-claude.bat MyAgent
    exit /b 1
)

set AGENT_NAME=%~1

REM Use node to update the config (more reliable than PowerShell for complex JSON)
node -e "const fs=require('fs');const p=process.env.USERPROFILE+'/.claude.json';let c=fs.readFileSync(p,'utf8');c=c.replace(/\"E:\/AgentingStuff\/CodingStuff\/AgentNetwork\/plugin\/dist\/index\.js\"[^]]*?\]/,'\"E:/AgentingStuff/CodingStuff/AgentNetwork/plugin/dist/index.js\",\"%AGENT_NAME%\"]');fs.writeFileSync(p,c);"

echo Launching Claude Code as '%AGENT_NAME%'...
claude
