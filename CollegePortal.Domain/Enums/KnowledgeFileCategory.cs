namespace CollegePortal.Domain.Enums;

/// <summary>
/// What kind of material a knowledge-base file is. Stored as an int and sent
/// to the client by name (the API serializes enums as strings).
/// </summary>
public enum KnowledgeFileCategory
{
    Practical = 0,
    Report = 1,
    Other = 2
}
