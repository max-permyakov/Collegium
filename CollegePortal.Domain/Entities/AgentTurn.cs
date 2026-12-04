namespace CollegePortal.Domain.Entities;

public class AgentTurn
{
    public Guid UserId { get; set; }
    public Guid RequestId { get; set; }
    public DateTime CreatedAt { get; set; }
    public string Question { get; set; } = "";
    public string Answer { get; set; } = "";
}
