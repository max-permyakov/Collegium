namespace CollegePortal.Domain.Enums;

/// <summary>Lifecycle of a Connect Four match.</summary>
public enum Connect4Status
{
    /// <summary>Created, waiting for the second player.</summary>
    Waiting = 0,

    /// <summary>Both seats are filled and moves are accepted.</summary>
    Active = 1,

    /// <summary>Somebody connected four or the board is full.</summary>
    Finished = 2,

    /// <summary>Withdrawn before the opponent joined.</summary>
    Cancelled = 3
}
