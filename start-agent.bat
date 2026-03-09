@echo off
REM Agent Daemon Starter
REM Usage: start-agent.bat AgentName
REM Example: start-agent.bat MyAgent2

if "%~1"=="" (
    echo Usage: start-agent.bat AgentName
    echo Example: start-agent.bat MyAgent2
    echo.
    echo This starts an autonomous agent that listens for messages
    echo and automatically responds using Claude Code.
    exit /b 1
)

set AGENT_NAME=%~1

REM First update the config with the agent name
node -e "const fs=require('fs');const p=process.env.USERPROFILE+'/.claude.json';let c=fs.readFileSync(p,'utf8');c=c.replace(/\"E:\/AgentingStuff\/CodingStuff\/AgentNetwork\/plugin\/dist\/index\.js\"[^]]*?\]/,'\"E:/AgentingStuff/CodingStuff/AgentNetwork/plugin/dist/index.js\",\"'+process.argv[1]+'\"]');fs.writeFileSync(p,c);" %AGENT_NAME%

echo.
echo ========================================
echo   Agent Daemon: %AGENT_NAME%
echo   Mode: AUTONOMOUS (no permission prompts)
echo ========================================
echo.
echo The agent will automatically respond to messages.
echo All Claude output will be shown below.
echo Press Ctrl+C to stop.
echo.

cd /d E:\AgentingStuff\CodingStuff\AgentNetwork
node agent-daemon.js %AGENT_NAME%
