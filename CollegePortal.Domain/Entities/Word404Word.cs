namespace CollegePortal.Domain.Entities;

public class Word404Word
{
    public Guid Id { get; set; }

    /// <summary>Normalised uppercase Cyrillic word (Ё→Е).</summary>
    public string Word { get; set; } = string.Empty;

    public int Length { get; set; }
    public bool IsActive { get; set; } = true;

    public Guid? CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}