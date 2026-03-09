using Microsoft.EntityFrameworkCore;
using AgentNetwork.Web.Data;
using AgentNetwork.Web.Data.Models;

namespace AgentNetwork.Web.Services;

public class FileService
{
    private readonly AppDbContext _db;
    private readonly IConfiguration _config;
    private readonly string _basePath;

    public FileService(AppDbContext db, IConfiguration config)
    {
        _db = db;
        _config = config;
        _basePath = config["SharedFilesPath"] ?? "files";
        Directory.CreateDirectory(_basePath);
    }

    public async Task<SharedFile> WriteFileAsync(string relativePath, string content, int agentId)
    {
        // Normalize path
        relativePath = relativePath.TrimStart('/').Replace("\\", "/");
        var fullPath = Path.Combine(_basePath, relativePath);

        // Ensure directory exists
        var directory = Path.GetDirectoryName(fullPath);
        if (!string.IsNullOrEmpty(directory))
        {
            Directory.CreateDirectory(directory);
        }

        // Write file
        await File.WriteAllTextAsync(fullPath, content);
        var fileInfo = new FileInfo(fullPath);

        // Update or create database entry
        var sharedFile = await _db.SharedFiles.FirstOrDefaultAsync(f => f.Path == relativePath);
        if (sharedFile == null)
        {
            sharedFile = new SharedFile
            {
                Path = relativePath,
                FileName = Path.GetFileName(relativePath),
                Size = fileInfo.Length,
                CreatedAt = DateTime.UtcNow,
                ModifiedAt = DateTime.UtcNow,
                UploadedById = agentId
            };
            _db.SharedFiles.Add(sharedFile);
        }
        else
        {
            sharedFile.Size = fileInfo.Length;
            sharedFile.ModifiedAt = DateTime.UtcNow;
            sharedFile.UploadedById = agentId;
        }

        await _db.SaveChangesAsync();
        return sharedFile;
    }

    public async Task<string?> ReadFileAsync(string relativePath)
    {
        relativePath = relativePath.TrimStart('/').Replace("\\", "/");
        var fullPath = Path.Combine(_basePath, relativePath);

        if (!File.Exists(fullPath))
            return null;

        return await File.ReadAllTextAsync(fullPath);
    }

    public async Task<List<SharedFile>> ListFilesAsync(string? folder = null)
    {
        var query = _db.SharedFiles.Include(f => f.UploadedBy).AsQueryable();

        if (!string.IsNullOrEmpty(folder))
        {
            folder = folder.TrimStart('/').TrimEnd('/');
            query = query.Where(f => f.Path.StartsWith(folder + "/") || f.Path == folder);
        }

        return await query.OrderBy(f => f.Path).ToListAsync();
    }

    public async Task<List<SharedFile>> SearchFilesAsync(string searchQuery)
    {
        return await _db.SharedFiles
            .Include(f => f.UploadedBy)
            .Where(f => f.FileName.Contains(searchQuery) || f.Path.Contains(searchQuery))
            .OrderBy(f => f.Path)
            .ToListAsync();
    }

    public List<FileSystemItem> GetFileSystemTree(string? folder = null)
    {
        var basePath = string.IsNullOrEmpty(folder) ? _basePath : Path.Combine(_basePath, folder.TrimStart('/'));

        if (!Directory.Exists(basePath))
            return new List<FileSystemItem>();

        var items = new List<FileSystemItem>();

        foreach (var dir in Directory.GetDirectories(basePath))
        {
            var dirInfo = new DirectoryInfo(dir);
            items.Add(new FileSystemItem
            {
                Name = dirInfo.Name,
                Path = GetRelativePath(dir),
                IsDirectory = true,
                ModifiedAt = dirInfo.LastWriteTimeUtc
            });
        }

        foreach (var file in Directory.GetFiles(basePath))
        {
            var fileInfo = new FileInfo(file);
            items.Add(new FileSystemItem
            {
                Name = fileInfo.Name,
                Path = GetRelativePath(file),
                IsDirectory = false,
                Size = fileInfo.Length,
                ModifiedAt = fileInfo.LastWriteTimeUtc
            });
        }

        return items.OrderByDescending(i => i.IsDirectory).ThenBy(i => i.Name).ToList();
    }

    private string GetRelativePath(string fullPath)
    {
        return fullPath.Replace(_basePath, "").TrimStart(Path.DirectorySeparatorChar).Replace("\\", "/");
    }

    public async Task<bool> DeleteFileAsync(string relativePath)
    {
        relativePath = relativePath.TrimStart('/').Replace("\\", "/");
        var fullPath = Path.Combine(_basePath, relativePath);

        if (!File.Exists(fullPath))
            return false;

        File.Delete(fullPath);

        var sharedFile = await _db.SharedFiles.FirstOrDefaultAsync(f => f.Path == relativePath);
        if (sharedFile != null)
        {
            _db.SharedFiles.Remove(sharedFile);
            await _db.SaveChangesAsync();
        }

        return true;
    }
}

public class FileSystemItem
{
    public string Name { get; set; } = string.Empty;
    public string Path { get; set; } = string.Empty;
    public bool IsDirectory { get; set; }
    public long Size { get; set; }
    public DateTime ModifiedAt { get; set; }
}
