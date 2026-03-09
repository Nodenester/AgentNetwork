FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

# Copy csproj and restore
COPY src/AgentNetwork.Web/AgentNetwork.Web.csproj ./AgentNetwork.Web/
RUN dotnet restore ./AgentNetwork.Web/AgentNetwork.Web.csproj

# Copy everything else and build
COPY src/ ./
RUN dotnet build ./AgentNetwork.Web/AgentNetwork.Web.csproj -c Release -o /app/build

# Publish
FROM build AS publish
RUN dotnet publish ./AgentNetwork.Web/AgentNetwork.Web.csproj -c Release -o /app/publish

# Final stage
FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final
WORKDIR /app

# Create directories for data
RUN mkdir -p /app/data /app/files

COPY --from=publish /app/publish .

# Expose port
EXPOSE 5050

# Set environment variables
ENV ASPNETCORE_URLS=http://+:5050
ENV ASPNETCORE_ENVIRONMENT=Production

ENTRYPOINT ["dotnet", "AgentNetwork.Web.dll"]
