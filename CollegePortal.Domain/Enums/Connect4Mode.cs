namespace CollegePortal.Domain.Enums;

/// <summary>How a Connect Four match was created.</summary>
public enum Connect4Mode
{
    /// <summary>Single player against the built-in bot.</summary>
    Bot = 0,

    /// <summary>Two users matched through the random queue.</summary>
    Random = 1,

    /// <summary>A direct invitation sent to a chat friend.</summary>
    Friend = 2,

    /// <summary>An open link that anyone with the code may join.</summary>
    Link = 3
}
