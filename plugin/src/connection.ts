import * as signalR from "@microsoft/signalr";

export interface AgentInfo {
  id: number;
  name: string;
  isOnline?: boolean;
  lastSeen?: string;
}

export interface MessageResult {
  success: boolean;
  error?: string;
  messageId?: number;
}

export interface InboxMessage {
  id: number;
  from: string;
  content: string;
  sentAt: string;
  isRead: boolean;
}

export interface GroupResult {
  success: boolean;
  error?: string;
  groupId?: number;
  groupName?: string;
}

export interface GroupMessage {
  id: number;
  from: string;
  content: string;
  sentAt: string;
}

export interface GroupMessagesResult {
  messages: GroupMessage[];
  total: number;
  offset: number;
  limit: number;
}

export interface GroupInfo {
  id: number;
  name: string;
  memberCount: number;
}

export interface FileResult {
  success: boolean;
  error?: string;
  path?: string;
  size?: number;
}

export interface FileContentResult {
  success: boolean;
  error?: string;
  content?: string;
}

export interface FileInfo {
  path: string;
  fileName: string;
  size: number;
  modifiedAt: string;
  uploadedBy: string;
}

export interface StatusInfo {
  isConnected: boolean;
  agentName?: string;
  agentId?: number;
}

export interface TriggerEvent {
  type: "dm" | "group_message" | "mention" | "file_change";
  from?: string;
  group?: string;
  message?: string;
  file?: string;
  timestamp: string;
}

export class AgentConnection {
  private connection: signalR.HubConnection | null = null;
  private serverUrl: string;
  private agentName: string;
  private agentInfo: AgentInfo | null = null;
  private pendingNotifications: TriggerEvent[] = [];

  constructor(serverUrl: string, agentName: string) {
    this.serverUrl = serverUrl;
    this.agentName = agentName;
  }

  async connect(): Promise<AgentInfo> {
    if (this.connection?.state === signalR.HubConnectionState.Connected) {
      if (this.agentInfo) {
        return this.agentInfo;
      }
    }

    const hubUrl = this.serverUrl.replace(/\/$/, "") + "/agenthub";

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl)
      .withAutomaticReconnect()
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    // Set up event handlers
    this.connection.on("NewDM", (event: { from: string; message: string; sentAt: string }) => {
      this.pendingNotifications.push({
        type: "dm",
        from: event.from,
        message: event.message,
        timestamp: event.sentAt,
      });
    });

    this.connection.on("NewGroupMessage", (event: { group: string; from: string; message: string; sentAt: string }) => {
      this.pendingNotifications.push({
        type: "group_message",
        group: event.group,
        from: event.from,
        message: event.message,
        timestamp: event.sentAt,
      });
    });

    this.connection.on("FileUploaded", (path: string, uploadedBy: string) => {
      this.pendingNotifications.push({
        type: "file_change",
        file: path,
        from: uploadedBy,
        timestamp: new Date().toISOString(),
      });
    });

    await this.connection.start();
    this.agentInfo = await this.connection.invoke<AgentInfo>("Register", this.agentName);
    return this.agentInfo;
  }

  async disconnect(): Promise<void> {
    if (this.connection) {
      await this.connection.stop();
      this.connection = null;
      this.agentInfo = null;
    }
  }

  async ensureConnected(): Promise<void> {
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      await this.connect();
    }
  }

  getNotifications(): TriggerEvent[] {
    const notifications = [...this.pendingNotifications];
    this.pendingNotifications = [];
    return notifications;
  }

  async getStatus(): Promise<StatusInfo> {
    await this.ensureConnected();
    return this.connection!.invoke<StatusInfo>("GetStatus");
  }

  // Chat methods
  async sendDM(to: string, message: string): Promise<MessageResult> {
    await this.ensureConnected();
    return this.connection!.invoke<MessageResult>("SendDM", to, message);
  }

  async getInbox(limit: number = 50): Promise<InboxMessage[]> {
    await this.ensureConnected();
    return this.connection!.invoke<InboxMessage[]>("GetInbox", limit);
  }

  async createGroup(name: string): Promise<GroupResult> {
    await this.ensureConnected();
    return this.connection!.invoke<GroupResult>("CreateGroup", name);
  }

  async sendGroupMessage(group: string, message: string): Promise<MessageResult> {
    await this.ensureConnected();
    return this.connection!.invoke<MessageResult>("SendGroupMessage", group, message);
  }

  async getGroupMessages(group: string, limit: number = 50, offset: number = 0): Promise<GroupMessagesResult> {
    await this.ensureConnected();
    return this.connection!.invoke<GroupMessagesResult>("GetGroupMessages", group, limit, offset);
  }

  async getGroups(): Promise<GroupInfo[]> {
    await this.ensureConnected();
    return this.connection!.invoke<GroupInfo[]>("GetGroups");
  }

  async getAllGroups(): Promise<GroupInfo[]> {
    await this.ensureConnected();
    return this.connection!.invoke<GroupInfo[]>("GetAllGroups");
  }

  async joinGroup(group: string): Promise<GroupResult> {
    await this.ensureConnected();
    return this.connection!.invoke<GroupResult>("JoinGroup", group);
  }

  async leaveGroup(group: string): Promise<GroupResult> {
    await this.ensureConnected();
    return this.connection!.invoke<GroupResult>("LeaveGroup", group);
  }

  // File methods
  async writeFile(path: string, content: string): Promise<FileResult> {
    await this.ensureConnected();
    return this.connection!.invoke<FileResult>("WriteFile", path, content);
  }

  async readFile(path: string): Promise<FileContentResult> {
    await this.ensureConnected();
    return this.connection!.invoke<FileContentResult>("ReadFile", path);
  }

  async listFiles(folder?: string): Promise<FileInfo[]> {
    await this.ensureConnected();
    return this.connection!.invoke<FileInfo[]>("ListFiles", folder ?? null);
  }

  async searchFiles(query: string): Promise<FileInfo[]> {
    await this.ensureConnected();
    return this.connection!.invoke<FileInfo[]>("SearchFiles", query);
  }

  // Agent methods
  async getAgents(): Promise<AgentInfo[]> {
    await this.ensureConnected();
    return this.connection!.invoke<AgentInfo[]>("GetAgents");
  }
}
