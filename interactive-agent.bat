@echo off
REM Interactive Agent
REM Usage: interactive-agent.bat AgentName

if "%~1"=="" (
    echo Usage: interactive-agent.bat AgentName
    exit /b 1
)

set AGENT_NAME=%~1

REM Update the config with the agent name
node -e "const fs=require('fs');const p=process.env.USERPROFILE+'/.claude.json';let c=fs.readFileSync(p,'utf8');c=c.replace(/\"E:\/AgentingStuff\/CodingStuff\/AgentNetwork\/plugin\/dist\/index\.js\"[^]]*?\]/,'\"E:/AgentingStuff/CodingStuff/AgentNetwork/plugin/dist/index.js\",\"'+process.argv[1]+'\"]');fs.writeFileSync(p,c);" %AGENT_NAME%

cd /d E:\AgentingStuff\CodingStuff\AgentNetwork
node agent-interactive.js %AGENT_NAME%
